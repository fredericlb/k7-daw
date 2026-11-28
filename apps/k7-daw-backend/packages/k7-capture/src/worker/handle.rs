//! handle.rs — what other threads hold of one captured workspace: the window, what the worker publishes, its mailbox.
//! What a reader gets wrong: no closure given to `run` ever holds a `Handle`, which would keep the worker alive (a cycle).

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use tokio::sync::{mpsc, oneshot};

use super::window::Window;
use crate::capture::LiveCapture;

/// What the worker publishes for any thread to read: no query waits on the worker (2123).
#[derive(Default)]
pub(super) struct Published {
    pub generation: AtomicU64,
    pub watching: AtomicBool,
    pub stopped: AtomicBool,
}

pub(super) type Task = Box<dyn FnOnce(&mut LiveCapture) + Send + 'static>;

pub(super) enum Msg {
    Paths(Vec<String>),
    Release,
    Run(Task),
    Flush(oneshot::Sender<()>),
    Stop(oneshot::Sender<()>),
    Abandon(oneshot::Sender<()>),
}

#[derive(Clone)]
pub struct Handle {
    pub(super) root: String,
    pub(super) window: Arc<Window>,
    pub(super) published: Arc<Published>,
    pub(super) tx: mpsc::UnboundedSender<Msg>,
}

impl Handle {
    pub fn root(&self) -> &str {
        &self.root
    }

    pub fn window(&self) -> &Arc<Window> {
        &self.window
    }

    pub fn hold(&self) {
        self.window.hold();
    }

    /// Closes a window and wakes the worker, which sweeps once the last one is closed.
    pub fn release(&self, label: &str) {
        self.window.release(label);
        let _ = self.tx.send(Msg::Release);
    }

    pub fn generation(&self) -> u64 {
        self.published.generation.load(Ordering::SeqCst)
    }

    pub fn watching(&self) -> bool {
        self.published.watching.load(Ordering::SeqCst) && !self.stopped()
    }

    pub fn stopped(&self) -> bool {
        self.published.stopped.load(Ordering::SeqCst)
    }

    /// `f` over the capture at once, between the worker's steps; None when the worker has stopped.
    pub async fn run<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut LiveCapture) -> R + Send + 'static,
    ) -> Option<R> {
        let (tx, rx) = oneshot::channel();
        let task: Task = Box::new(move |c| {
            let _ = tx.send(f(c));
        });
        self.tx.send(Msg::Run(task)).ok()?;
        rx.await.ok()
    }

    /// One full sweep through the worker's windowed scan, answered once it ran (or was skipped by an open window).
    pub async fn flush(&self) -> Option<()> {
        let (tx, rx) = oneshot::channel();
        self.tx.send(Msg::Flush(tx)).ok()?;
        rx.await.ok()
    }

    /// Tests only: the worker ends as a killed process would, its index not saved; answers once it has.
    #[doc(hidden)]
    pub async fn abandon(&self) {
        let (tx, rx) = oneshot::channel();
        if self.tx.send(Msg::Abandon(tx)).is_ok() {
            let _ = rx.await;
        }
    }

    /// Stops the capture (its index saved), the timers and the watch; answers once it has.
    pub async fn stop(&self) {
        let (tx, rx) = oneshot::channel();
        if self.tx.send(Msg::Stop(tx)).is_ok() {
            let _ = rx.await;
        }
    }
}
