//! progress.rs — how far a clone has gone, read by another thread while the blocking one works.
//! What a reader gets wrong: the sink is the blocking thread's own, reached without an argument, so a fetch or an
//! LFS download outside a watched clone counts into nothing.

use std::cell::RefCell;
use std::sync::Arc;
use std::sync::atomic::{AtomicU8, AtomicU64, Ordering};

pub use git_rules::ClonePhase as Phase;

/// The clone as it stands: its phase, and how much of it is done out of its total (0 while unknown).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Snapshot {
    pub phase: Phase,
    pub done: u64,
    pub total: u64,
}

const PHASES: [Phase; 4] = [
    Phase::Connect,
    Phase::Objects,
    Phase::Checkout,
    Phase::Files,
];

/// The counters one clone writes and any thread reads.
#[derive(Debug, Default)]
pub struct Progress {
    phase: AtomicU8,
    done: AtomicU64,
    total: AtomicU64,
}

impl Progress {
    /// The clone as it stands; a count never reads past its known total.
    pub fn snapshot(&self) -> Snapshot {
        let phase = PHASES[usize::from(self.phase.load(Ordering::Relaxed)).min(3)];
        let total = self.total.load(Ordering::Relaxed);
        let done = self.done.load(Ordering::Relaxed);
        Snapshot {
            phase,
            done: if total > 0 { done.min(total) } else { done },
            total,
        }
    }

    fn enter(&self, phase: Phase, total: u64) {
        let at = PHASES.iter().position(|p| *p == phase).unwrap_or(0) as u8;
        self.done.store(0, Ordering::Relaxed);
        self.total.store(total, Ordering::Relaxed);
        self.phase.store(at, Ordering::Relaxed);
    }
}

thread_local! {
    static SINK: RefCell<Option<Arc<Progress>>> = const { RefCell::new(None) };
}

/// Runs `f` with `p` as this thread's sink, and puts the previous one back after.
pub(crate) fn scoped<T>(p: Option<Arc<Progress>>, f: impl FnOnce() -> T) -> T {
    let before = SINK.with(|s| s.replace(p));
    let out = f();
    SINK.with(|s| *s.borrow_mut() = before);
    out
}

fn with(f: impl FnOnce(&Progress)) {
    SINK.with(|s| {
        if let Some(p) = s.borrow().as_ref() {
            f(p);
        }
    });
}

/// Starts `phase` with its total (0 when unknown).
pub(crate) fn enter(phase: Phase, total: u64) {
    with(|p| p.enter(phase, total));
}

/// Sets the current phase's count and total, as libgit2's callbacks give both.
pub(crate) fn set(done: u64, total: u64) {
    with(|p| {
        p.total.store(total, Ordering::Relaxed);
        p.done.store(done, Ordering::Relaxed);
    });
}

/// Adds `n` to the current phase's count.
pub(crate) fn add(n: u64) {
    with(|p| {
        p.done.fetch_add(n, Ordering::Relaxed);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sink_counts_only_inside_its_scope() {
        let p = Arc::new(Progress::default());
        add(5);
        scoped(Some(p.clone()), || {
            enter(Phase::Files, 100);
            add(30);
            add(30);
        });
        add(5);
        let s = p.snapshot();
        assert_eq!((s.phase, s.done, s.total), (Phase::Files, 60, 100));
    }

    #[test]
    fn a_count_never_reads_past_its_total() {
        let p = Arc::new(Progress::default());
        scoped(Some(p.clone()), || {
            enter(Phase::Objects, 10);
            set(12, 10);
        });
        assert_eq!(p.snapshot().done, 10);
    }
}
