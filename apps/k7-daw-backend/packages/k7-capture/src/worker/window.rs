//! window.rs — a root's mutation windows, moved synchronously by whoever opens one (2121).
//! What a reader gets wrong: the epoch moves on a hold AND on a release, so a scan that spanned a whole window is dropped too.

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};

#[derive(Default)]
pub struct Window {
    count: AtomicU32,
    epoch: AtomicU64,
    closed: AtomicBool,
    labels: Mutex<Vec<String>>,
}

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Window {
    /// Opens a window, before the verb's first write.
    pub fn hold(&self) {
        self.count.fetch_add(1, Ordering::SeqCst);
        self.epoch.fetch_add(1, Ordering::SeqCst);
    }

    /// Closes a window, clamped at zero; its label names the next batch.
    pub(crate) fn release(&self, label: &str) {
        if !label.is_empty() {
            locked(&self.labels).push(label.to_string());
        }
        // Set before the count moves, so a flush that sees the count at zero sees this too.
        self.closed.store(true, Ordering::SeqCst);
        loop {
            let c = self.count.load(Ordering::SeqCst);
            let next = c.saturating_sub(1);
            if self
                .count
                .compare_exchange(c, next, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
            {
                break;
            }
        }
        self.epoch.fetch_add(1, Ordering::SeqCst);
    }

    /// Tests only: `Handle::release` is the API, since it also wakes the worker.
    #[doc(hidden)]
    pub fn release_for_test(&self, label: &str) {
        self.release(label);
    }

    pub fn count(&self) -> u32 {
        self.count.load(Ordering::SeqCst)
    }

    pub fn epoch(&self) -> u64 {
        self.epoch.load(Ordering::SeqCst)
    }

    /// Whether a window closed since the last call: the next scan sweeps whole.
    pub(super) fn take_closed(&self) -> bool {
        self.closed.swap(false, Ordering::SeqCst)
    }

    pub(super) fn take_labels(&self) -> Vec<String> {
        std::mem::take(&mut *locked(&self.labels))
    }
}
