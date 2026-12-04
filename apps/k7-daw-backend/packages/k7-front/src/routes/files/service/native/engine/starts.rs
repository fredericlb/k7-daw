//! The engine started at the open, and the project pushed after a write: the `startEngine` and `push` ops.
//! What a reader gets wrong: the project is the marker's, read from the disk, so no memory is asked.

use serde_json::Value;

use super::Host;
use super::routes::Engine;
use crate::routes::files::service::native::entries::blocking;
use k7_file_service::space::Space;

/// How long a push waits for the start it queued, so the revision a verb answers is read after the project's own work.
const START_WAIT: std::time::Duration = std::time::Duration::from_secs(5);

/// The starts queued and not yet begun, keyed by root and project, with who waits on each.
pub(crate) type Queued = std::sync::Arc<
    std::sync::Mutex<
        std::collections::HashMap<String, Vec<tokio::sync::oneshot::Sender<std::time::Duration>>>,
    >,
>;

impl Engine {
    /// `startEngineForActive`: the active project's module folders watched and the session told to start it, if there is one.
    pub async fn start_active(&self, root: &str) {
        self.started(root, false).await;
    }

    /// The same, answering once the session has run the start when `wait` is set, as far as `START_WAIT` allows.
    async fn started(&self, root: &str, wait: bool) {
        let home = self.host.home_now();
        let r = root.to_string();
        let found = blocking(move || Space::open(&home, &r).active().ok().flatten()).await;
        let Some(project) = found.flatten() else {
            return;
        };
        let root = root.to_string();
        let (tx, rx) = tokio::sync::oneshot::channel();
        let queued = std::time::Instant::now();
        let key = format!("{root}\n{project}");
        // A start still waiting reads the disk when it begins, so a later write joins it rather than queue a compile of its own.
        let joined = {
            let mut q = self.queued_starts.lock().unwrap_or_else(|p| p.into_inner());
            match q.get_mut(&key) {
                Some(waiting) => {
                    waiting.push(tx);
                    true
                }
                None => {
                    q.insert(key.clone(), vec![tx]);
                    false
                }
            }
        };
        if !joined {
            let q = self.queued_starts.clone();
            self.link.session(Some(&root)).enqueue(move |s| async move {
                // Taken off the queue as it begins: a write from here on needs a start after this one.
                let waiting = q
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .remove(&key)
                    .unwrap_or_default();
                let waited = queued.elapsed();
                s.start(&root, &project).await;
                for w in waiting {
                    let _ = w.send(waited);
                }
            });
        }
        if wait {
            // The push's legs past the verb: the wait behind the session's earlier jobs, then the whole start.
            match tokio::time::timeout(START_WAIT, rx).await {
                Ok(Ok(waited)) => (self.log)(&format!(
                    "[push] queued {} ms, started in {} ms{}",
                    waited.as_millis(),
                    queued.elapsed().saturating_sub(waited).as_millis(),
                    if joined {
                        " (joined the start already queued)"
                    } else {
                        ""
                    }
                )),
                _ => (self.log)(&format!(
                    "[push] not started within {} s",
                    START_WAIT.as_secs()
                )),
            }
        }
    }

    /// A write landed inside the open project: its compiled document dropped, then the project started again.
    pub async fn push_active(&self, root: &str) {
        self.host.invalidate(root);
        self.started(root, true).await;
    }

    /// The `startEngine` op: the engine pointed at the active project unless this is a tree open, and the workspace's revision.
    pub async fn start_engine(&self, root: &str, start: bool) -> Value {
        if start {
            // An open builds the project afresh: the engine forgets what it holds first, ahead of the start in the queue.
            let session = self.link.session(Some(root));
            let (tx, rx) = tokio::sync::oneshot::channel();
            session.enqueue(move |s| async move {
                s.forget_project();
                let _ = tx.send(());
            });
            let _ = rx.await;
            self.start_active(root).await;
        }
        let (host, r) = (self.host.clone(), root.to_string());
        let rev = blocking(move || host.revision(&r)).await;
        Value::String(rev.unwrap_or_default())
    }

    /// The load the link holds for the workspace's active project, without waiting for a queued start.
    pub async fn load_now(&self, root: &str) -> Value {
        let (home, r) = (self.host.home_now(), root.to_string());
        let active = blocking(move || Space::open(&home, &r).active().ok().flatten())
            .await
            .flatten();
        self.link
            .session(Some(root))
            .engine_load_of(active.as_deref())
            .map_or(Value::Null, |p| Value::String(p.as_str().to_string()))
    }
}
