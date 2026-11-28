//! lifecycle.rs — the engine's starts, stops and relaunches, one at a time: a start runs off the core's task,
//! and an `engine.*` command or a part's replace that arrives meanwhile waits in a queue for its result.
//! What a reader gets wrong: `epoch` moves at every start and stop, so a liveness check begun before one is void.
//! Why serialized, and the crash watch's check off the task: `apps/k7-daw-backend/packages/k7-supervisor/docs/supervisorPolicy.md`.

use std::time::Instant;

use tokio::sync::oneshot;

use super::{Core, DEREGISTER_BOUND, Msg, settle};
use crate::crash_loop;
use crate::engine::StartKind;
use crate::log;
use crate::protocol::{Command, SafeMode, result_frame};

use super::ctx::{EngineUp, EngineView, Event};

/// A lifecycle step asked while a start was in flight, applied once its result is in.
pub(super) enum Step {
    Command(Command),
    Replace(String),
}

impl Core {
    /// `engine.start`, `engine.stop` and `engine.restart`, queued behind a start in flight.
    pub(super) fn lifecycle(&mut self, c: Command) {
        if self.starting {
            self.pending.push_back(Step::Command(c));
            return;
        }
        match c.cmd.as_str() {
            "engine.start" => {
                // Asked by the user, so a normal start whatever the crashes were: the way out of safe mode.
                self.crashes.reset();
                self.start_engine(Some(c.id), 0);
            }
            "engine.stop" => {
                let acks = self.stop_engine();
                let frames = self.frames.clone();
                // Out of the pickers NOW rather than aging out, which is what Stop is beside Restart.
                tokio::spawn(async move {
                    settle(acks, DEREGISTER_BOUND).await;
                    frames.emit(&result_frame(c.id, true, ""));
                });
            }
            _ => {
                let _ = self.stop_engine();
                self.start_engine(Some(c.id), 0);
            }
        }
    }

    /// A part's ask to swap an adopted engine for a normal one, queued like a command.
    pub(super) fn replace(&mut self, why: String) {
        if self.starting {
            self.pending.push_back(Step::Replace(why));
            return;
        }
        self.epoch += 1;
        self.engine.stop();
        self.snap.owns_engine = false;
        self.set_error(&why);
        self.snap.safe_mode = None;
        self.engine_down(false, None);
        self.start_engine(None, 0);
    }

    /// What waited behind the start just ended, until one of them starts again.
    fn drain(&mut self) {
        while !self.starting {
            match self.pending.pop_front() {
                Some(Step::Command(c)) => self.lifecycle(c),
                Some(Step::Replace(why)) => self.replace(why),
                None => break,
            }
        }
    }

    /// Spawn or adopt off this task, in safe mode when `safe` > 0; the result comes back as a message.
    pub(super) fn start_engine(&mut self, reply: Option<i64>, safe: u32) {
        self.snap.user_stopped = false;
        self.starting = true;
        self.epoch += 1;
        let ask = crate::engine::StartAsk {
            first_port: self.settings.port,
            port_fixed: self.settings.port_fixed,
            origins: self.origins.clone(),
            safe_mode_crashes: safe,
            lan: self.settings.lan_open,
        };
        let engine = self.engine.clone();
        let tx = self.tx.clone();
        self.inflight = Some(tokio::task::spawn_blocking(move || {
            let started = engine.start(&ask);
            let _ = tx.send(Msg::Started {
                started,
                safe,
                reply,
            });
        }));
    }

    pub(super) fn on_msg(&mut self, m: Msg) {
        match m {
            Msg::Started {
                started,
                safe,
                reply,
            } => {
                self.on_started(started, safe, reply);
                self.drain();
            }
            Msg::Alive { epoch, alive } => {
                self.checking = false;
                if epoch == self.epoch && !alive {
                    self.engine_gone();
                }
            }
        }
    }

    fn on_started(&mut self, started: crate::engine::Started, safe: u32, reply: Option<i64>) {
        self.starting = false;
        self.inflight = None;
        if started.port > 0 && started.port != self.snap.engine_port {
            log::host(&format!(
                "the engine serves on :{}, which the presence now carries",
                started.port
            ));
            self.snap.engine_port = started.port;
        }
        match &started.kind {
            StartKind::Spawned | StartKind::Adopted => {
                self.snap.owns_engine = started.kind == StartKind::Spawned;
                self.snap.status = "running".into();
                self.snap.error.clear();
            }
            StartKind::Missing => self.set_error("engine binary not found (build it)"),
            StartKind::Error(why) => self.set_error(&format!("spawn failed: {why}")),
        }
        let up = self.snap.status == "running";
        if up {
            self.crashes.started(Instant::now());
            let spawned_safe = started.kind == StartKind::Spawned && safe > 0;
            self.snap.safe_mode = spawned_safe.then(|| SafeMode {
                crashes: safe,
                suspect: String::new(),
            });
            let _ = self.view_tx.send(EngineView {
                up: true,
                port: self.snap.engine_port,
                owns: self.snap.owns_engine,
            });
            let ev = EngineUp {
                port: self.snap.engine_port,
                adopted: started.kind == StartKind::Adopted,
                safe_mode_crashes: safe,
            };
            self.last_up = Some(ev);
            self.tell_all(|| Event::EngineUp(ev));
        } else {
            // The app shows the error; the log is what is still there tomorrow.
            log::host(&format!("engine did not start: {}", self.snap.error));
            // A start the user asked for is no crash watch's: only a relaunch backs off.
            if reply.is_none() {
                self.crashes.start_failed(Instant::now());
            }
        }
        self.publish();
        if let Some(id) = reply {
            let error = self.snap.error.clone();
            self.reply(id, up, &error);
        }
    }

    pub(super) fn engine_down(&mut self, user: bool, ack: Option<&mut Vec<oneshot::Receiver<()>>>) {
        self.last_up = None;
        let _ = self.view_tx.send(EngineView {
            up: false,
            port: self.snap.engine_port,
            owns: false,
        });
        match ack {
            Some(acks) => acks.extend(self.broadcast(|a| Event::EngineDown { user, ack: Some(a) })),
            None => self.tell_all(|| Event::EngineDown { user, ack: None }),
        }
    }

    /// The user's stop: the crash count goes, only an engine we OWN is killed; the acks of the parts that deregister.
    fn stop_engine(&mut self) -> Vec<oneshot::Receiver<()>> {
        self.epoch += 1;
        self.snap.user_stopped = true;
        self.crashes.reset();
        self.snap.safe_mode = None;
        if self.snap.owns_engine {
            self.engine.stop();
        }
        self.snap.owns_engine = false;
        self.snap.status = "stopped".into();
        self.snap.error.clear();
        // Gone with the engine: what the parts read of it.
        self.patches.retain(|p| !p.1);
        let mut acks = Vec::new();
        self.engine_down(true, Some(&mut acks));
        self.publish();
        acks
    }

    /// The watch's tick: the engine's liveness asked off this task, since judging an adopted pid runs `ps`.
    pub(super) fn crash_watch(&mut self) {
        if self.shutting_down || self.snap.user_stopped {
            self.crashes.reset();
            return;
        }
        if self.snap.status == "stopped" || self.starting {
            return;
        }
        if self.checking {
            return;
        }
        self.checking = true;
        let (engine, tx, epoch) = (self.engine.clone(), self.tx.clone(), self.epoch);
        tokio::task::spawn_blocking(move || {
            let alive = engine.running();
            let _ = tx.send(Msg::Alive { epoch, alive });
        });
    }

    /// The engine was found dead with nothing started or stopped since the check began.
    fn engine_gone(&mut self) {
        if self.shutting_down
            || self.snap.user_stopped
            || self.starting
            || self.snap.status == "stopped"
        {
            return;
        }
        if !self.crashes.up() {
            self.relaunch_when_due();
            return;
        }
        self.crashes.died(Instant::now());
        log::host(&format!(
            "engine is gone ({} quick crash(es) in a row)",
            self.crashes.quick_crashes()
        ));
        self.set_error("engine exited — restarting…");
        self.engine_down(false, None);
        self.publish();
        self.relaunch_when_due();
    }

    /// Relaunch an engine that died unasked, backing off and then in safe mode when it keeps dying.
    fn relaunch_when_due(&mut self) {
        if !self.crashes.due(Instant::now()) {
            return;
        }
        // In safe mode the count says how many crashes put it there, never less, even after a long run.
        let safe = if self.crashes.safe_mode() {
            self.crashes
                .quick_crashes()
                .max(crash_loop::SAFE_MODE_AFTER)
        } else {
            0
        };
        log::host(if safe > 0 {
            "relaunching the engine in SAFE MODE: no external plugin will load until it is restarted by hand"
        } else {
            "relaunching the engine"
        });
        self.start_engine(None, safe);
    }
}
