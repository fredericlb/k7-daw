//! baseline.rs — the last document the engine applied, per session: what the next diff starts from.
//! What a reader gets wrong: a baseline is trusted only while the engine's epoch for the session is the one it
//! was adopted under; an engine that reset the session on its own (an abandoned project) made it stale.

use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// The document of a session nobody has sent one to: what the engine's own empty model holds.
pub fn empty_doc() -> Value {
    json!({
        "name": "untitled", "tempo": 120.0, "sampleRate": 48000, "timeSigNumerator": 4, "timeSigDenominator": 4,
        "masterVolume": 0.0, "masterPlugins": [], "tracks": []
    })
}

/// Every session's baseline with the engine epoch it was adopted under.
#[derive(Default)]
pub struct Baselines {
    held: Mutex<HashMap<String, (Arc<Value>, u64)>>,
}

impl Baselines {
    /// The baseline of `session` while `epoch` is the one it was adopted under, else the empty document.
    pub fn get(&self, session: &str, epoch: u64) -> Arc<Value> {
        let held = self.held.lock().unwrap_or_else(|e| e.into_inner());
        match held.get(session) {
            Some((doc, at)) if *at == epoch => doc.clone(),
            _ => Arc::new(empty_doc()),
        }
    }

    pub fn adopt(&self, session: &str, doc: Arc<Value>, epoch: u64) {
        self.held
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(session.to_owned(), (doc, epoch));
    }

    /// Forgets the baseline: the session was reset, or released.
    pub fn clear(&self, session: &str) {
        self.held
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session);
    }

    /// Whether a baseline is held for `session` under `epoch`.
    pub fn holds(&self, session: &str, epoch: u64) -> bool {
        let held = self.held.lock().unwrap_or_else(|e| e.into_inner());
        held.get(session).is_some_and(|(_, at)| *at == epoch)
    }
}
