//! core — the supervisor proper: one task owns the state (the engine's lifecycle, the settings, the snapshot)
//! and everything else reaches it by message, so nothing needs a lock. It starts or adopts the engine, relaunches
//! one that died through the crash loop, answers `engine.*` and `shutdown`, routes every other command to the
//! part that named it, and emits a snapshot only when its bytes changed. Blocking work runs off this task.
//! The paces and the order of a shutdown: `apps/k7-daw-backend/packages/k7-supervisor/docs/supervisorPolicy.md`.

mod ctx;
mod lifecycle;

pub use ctx::{Ack, Ctx, EngineAsk, EngineUp, EngineView, Event, PartSpec, Patch};

use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::time::Duration;

use tokio::sync::{mpsc, oneshot, watch};
use tokio::time::{MissedTickBehavior, interval, timeout};

use crate::crash_loop::CrashLoop;
use crate::engine::{Engine, Started};
use crate::frames::Frames;
use crate::host_lock::{Holder, HostLock};
use crate::identity::{self, Identity};
use crate::log;
use crate::paths::{self, Paths};
use crate::protocol::{Command, Snapshot, result_frame, state_frame};
use crate::settings::{Settings, Store};
use ctx::ToCore;

/// The engine's crash watch.
const WATCH: Duration = Duration::from_secs(2);
/// A hung registry must not hold the quit open: an app gives a few seconds in all.
const DEREGISTER_BOUND: Duration = Duration::from_millis(1500);
/// The longest a start may run, the app's own bound and a margin: a quit waits for it, then stops what it brought.
const START_BOUND: Duration = Duration::from_secs(25);

/// What drives the core from outside: the app's commands, and the end of the app or a signal.
#[derive(Debug)]
pub enum Input {
    Command(Command),
    Shutdown,
}

/// Everything a run is started with.
pub struct Boot {
    pub paths: Paths,
    pub store: Store,
    pub frames: Frames,
    /// `$STUDIO_ENGINE`.
    pub engine_binary: Option<PathBuf>,
    pub parts: Vec<PartSpec>,
}

enum Msg {
    Started {
        started: Started,
        safe: u32,
        reply: Option<i64>,
    },
    /// The crash watch's liveness check, void when `epoch` is no longer the core's.
    Alive { epoch: u64, alive: bool },
}

struct PartHandle {
    name: &'static str,
    tx: mpsc::UnboundedSender<Event>,
    start: fn(Ctx, mpsc::UnboundedReceiver<Event>),
    cx: Ctx,
    restarts: u32,
}

/// How often a part whose task ended (a panic) is started again before it is left stopped.
const PART_RESTARTS: u32 = 3;

struct Core {
    paths: Paths,
    store: Store,
    frames: Frames,
    identity: Identity,
    settings: Settings,
    settings_tx: watch::Sender<Settings>,
    view_tx: watch::Sender<EngineView>,
    engine: Engine,
    lock: HostLock,
    snap: Snapshot,
    patches: Vec<(&'static str, bool, Patch)>,
    parts: Vec<PartHandle>,
    routes: HashMap<&'static str, usize>,
    last_frame: String,
    crashes: CrashLoop,
    starting: bool,
    /// The start in flight, which a shutdown waits for before it stops the engine.
    inflight: Option<tokio::task::JoinHandle<()>>,
    pending: VecDeque<lifecycle::Step>,
    /// Moves at every start and stop: a liveness answer of another generation is ignored.
    epoch: u64,
    checking: bool,
    /// The engine as the parts were last told it came up, replayed to a part started again.
    last_up: Option<EngineUp>,
    shutting_down: bool,
    origins: String,
    tx: mpsc::UnboundedSender<Msg>,
}

/// Run the supervisor until `inputs` ends or says Shutdown; Err with why it could not start.
pub async fn run(boot: Boot, mut inputs: mpsc::UnboundedReceiver<Input>) -> Result<(), String> {
    let lock = HostLock::new(boot.paths.host_pid());
    // Before anything is spawned or adopted: a second supervisor would adopt the FIRST one's engine.
    match lock.acquire() {
        Holder::Nobody => {}
        Holder::Pid(p) => {
            return Err(format!(
                "an engine supervisor is already running (pid {p}) — quit it first"
            ));
        }
        Holder::Unknown => {
            return Err("an engine supervisor is already running (pid -1) — quit it first".into());
        }
    }
    let settings = boot.store.load();
    let identity = identity::ensure(&boot.paths.engine_id());
    let (settings_tx, settings_rx) = watch::channel(settings.clone());
    let (view_tx, view_rx) = watch::channel(EngineView::default());
    let (tx, mut rx) = mpsc::unbounded_channel::<Msg>();
    let (part_tx, mut part_rx) = mpsc::unbounded_channel::<ToCore>();
    let engine = Engine::new(
        boot.paths.clone(),
        identity.clone(),
        boot.frames.clone(),
        boot.engine_binary,
    );
    let mut core = Core {
        snap: Snapshot {
            engine_port: settings.port,
            ..Snapshot::default()
        },
        paths: boot.paths,
        store: boot.store,
        frames: boot.frames,
        identity,
        settings,
        settings_tx,
        view_tx,
        engine,
        lock,
        patches: Vec::new(),
        parts: Vec::new(),
        routes: HashMap::new(),
        last_frame: String::new(),
        crashes: CrashLoop::default(),
        starting: false,
        inflight: None,
        pending: VecDeque::new(),
        epoch: 0,
        checking: false,
        last_up: None,
        shutting_down: false,
        origins: String::new(),
        tx: tx.clone(),
    };
    for spec in boot.parts {
        let (ptx, prx) = mpsc::unbounded_channel();
        let cx = Ctx {
            name: spec.name,
            paths: core.paths.clone(),
            identity: core.identity.clone(),
            frames: core.frames.clone(),
            settings: settings_rx.clone(),
            engine: view_rx.clone(),
            to_core: part_tx.clone(),
        };
        for c in spec.commands {
            core.routes.insert(c, core.parts.len());
        }
        core.parts.push(PartHandle {
            name: spec.name,
            tx: ptx,
            start: spec.start,
            cx: cx.clone(),
            restarts: 0,
        });
        (spec.start)(cx, prx);
    }
    // The first snapshot: the app draws nothing until it arrives.
    core.publish();
    log::host("supervisor started (rust)");
    let acks = core.broadcast(Event::Boot);
    for ack in acks {
        let _ = ack.await;
    }
    // What the parts asked during their boot (origins, settings) is in before the engine starts.
    while let Ok(m) = part_rx.try_recv() {
        core.on_part(m);
    }
    core.start_engine(None, 0);
    let mut watch_tick = interval(WATCH);
    let mut lock_tick = interval(crate::host_lock::REFRESH);
    watch_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    lock_tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    loop {
        tokio::select! {
            input = inputs.recv() => match input {
                Some(Input::Command(c)) if c.cmd == "shutdown" => break,
                Some(Input::Command(c)) => core.on_command(c),
                Some(Input::Shutdown) | None => break,
            },
            Some(m) = rx.recv() => core.on_msg(m),
            Some(m) = part_rx.recv() => core.on_part(m),
            _ = watch_tick.tick() => {
                core.watch_parts();
                core.crash_watch();
            }
            _ = lock_tick.tick() => core.lock.refresh(),
        }
    }
    core.shutdown(&mut rx).await;
    Ok(())
}

/// Every ack awaited, at most `bound` in all.
async fn settle(acks: Vec<oneshot::Receiver<()>>, bound: Duration) {
    let _ = timeout(bound, async {
        for a in acks {
            let _ = a.await;
        }
    })
    .await;
}

impl Core {
    fn publish(&mut self) {
        let mut s = self.snap.clone();
        for (_, _, p) in &self.patches {
            p(&mut s);
        }
        s.engine_id = self.identity.id.clone();
        s.audio_priority = self.settings.audio_priority.clone();
        s.lan_open = self.settings.lan_open;
        s.root_path = paths::utf8(&self.paths.root_dir());
        s.merged_log_path = paths::utf8(&self.paths.merged_log());
        s.status.clone_from(&self.snap.status);
        s.error.clone_from(&self.snap.error);
        s.safe_mode.clone_from(&self.snap.safe_mode);
        s.owns_engine = self.snap.owns_engine;
        s.user_stopped = self.snap.user_stopped;
        s.engine_port = self.snap.engine_port;
        let bytes = state_frame(&s).to_string();
        if bytes != self.last_frame {
            self.frames.emit_line(&bytes);
            self.last_frame = bytes;
        }
    }

    /// `make(ack)` sent to every part; the acks to wait on.
    fn broadcast(&self, make: impl Fn(Ack) -> Event) -> Vec<oneshot::Receiver<()>> {
        let mut acks = Vec::new();
        for p in &self.parts {
            let (a, r) = oneshot::channel();
            if p.tx.send(make(a)).is_ok() {
                acks.push(r);
            }
        }
        acks
    }

    fn tell_all(&self, make: impl Fn() -> Event) {
        for p in &self.parts {
            let _ = p.tx.send(make());
        }
    }

    fn reply(&self, id: i64, ok: bool, message: &str) {
        self.frames.emit(&result_frame(id, ok, message));
    }

    fn on_part(&mut self, m: ToCore) {
        match m {
            ToCore::Patch {
                part,
                engine_scoped,
                patch,
            } => {
                match self
                    .patches
                    .iter_mut()
                    .find(|p| p.0 == part && p.1 == engine_scoped)
                {
                    Some(slot) => *slot = (part, engine_scoped, patch),
                    None => self.patches.push((part, engine_scoped, patch)),
                }
                // Applied in the parts' order, whatever order they first patched in.
                let order = |n: &str| {
                    self.parts
                        .iter()
                        .position(|p| p.name == n)
                        .unwrap_or(usize::MAX)
                };
                let mut keyed: Vec<_> = std::mem::take(&mut self.patches)
                    .into_iter()
                    .map(|p| (order(p.0), p))
                    .collect();
                keyed.sort_by_key(|k| (k.0, k.1.1));
                self.patches = keyed.into_iter().map(|k| k.1).collect();
            }
            ToCore::Settings(f, saved) => {
                f(&mut self.settings);
                self.store.save(&self.settings);
                let _ = self.settings_tx.send(self.settings.clone());
                let _ = saved.send(());
            }
            ToCore::Origins(o) => self.origins = o,
            ToCore::SafeMode(m) => self.snap.safe_mode = Some(m),
            ToCore::Engine(EngineAsk::Replace(why)) => self.replace(why),
            ToCore::Engine(EngineAsk::Kill) => {
                // A start in flight brings a new engine, which the crash watch judges itself.
                if self.snap.owns_engine && !self.starting {
                    self.engine.stop();
                }
            }
        }
        self.publish();
    }

    /// A part whose task is gone (its panic is in the log) started again with a fresh channel, a few times at most.
    fn watch_parts(&mut self) {
        let up = self.last_up;
        for p in &mut self.parts {
            if !p.tx.is_closed() || p.restarts > PART_RESTARTS {
                continue;
            }
            p.restarts += 1;
            if p.restarts > PART_RESTARTS {
                log::host(&format!(
                    "the {} part stopped again: left stopped, its commands unanswered",
                    p.name
                ));
                continue;
            }
            log::host(&format!(
                "the {} part stopped (see the panic above): started again",
                p.name
            ));
            let (tx, rx) = mpsc::unbounded_channel();
            (p.start)(p.cx.clone(), rx);
            let (ack, _) = oneshot::channel();
            let _ = tx.send(Event::Boot(ack));
            if let Some(ev) = up {
                let _ = tx.send(Event::EngineUp(ev));
            }
            p.tx = tx;
        }
    }

    fn set_error(&mut self, why: &str) {
        self.snap.status = "error".into();
        self.snap.error = why.into();
    }

    fn on_command(&mut self, c: Command) {
        match c.cmd.as_str() {
            "engine.start" | "engine.stop" | "engine.restart" => self.lifecycle(c),
            name => match self.routes.get(name).and_then(|&i| self.parts.get(i)) {
                Some(p) => {
                    let _ = p.tx.send(Event::Command(c));
                }
                None => self.reply(c.id, false, &format!("{name} is not a supervisor command")),
            },
        }
    }

    /// Parts told first and given 1.5 s, then the engine stopped, adopted or not: one left listening holds the device.
    async fn shutdown(&mut self, rx: &mut mpsc::UnboundedReceiver<Msg>) {
        self.shutting_down = true;
        settle(self.broadcast(Event::Shutdown), DEREGISTER_BOUND).await;
        // A start still running would spawn or record its engine after the stop below, which would leave it behind.
        if let Some(start) = self.inflight.take()
            && timeout(START_BOUND, start).await.is_err()
        {
            log::host(
                "the engine's start is still running at the quit; its engine may be left behind",
            );
        }
        let mut asked: Vec<i64> = std::mem::take(&mut self.pending)
            .into_iter()
            .filter_map(|s| match s {
                lifecycle::Step::Command(c) => Some(c.id),
                lifecycle::Step::Replace(_) => None,
            })
            .collect();
        while let Ok(m) = rx.try_recv() {
            if let Msg::Started {
                reply: Some(id), ..
            } = m
            {
                asked.push(id);
            }
        }
        for id in asked {
            self.reply(id, false, "the supervisor is shutting down");
        }
        let engine = self.engine.clone();
        let _ = tokio::task::spawn_blocking(move || engine.stop()).await;
        self.lock.release();
    }
}
