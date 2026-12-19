// clone.rs — a clone as the backend runs it, in the background and resumed after a cut: what `GET /git/clone` lists.
// A reader would get wrong that one fraction spans the clone: each phase counts in its own unit and starts again at 0.

use serde::{Deserialize, Serialize};

/// The step a clone is at, in the order it takes them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum ClonePhase {
    /// Asking the remote for its branches: nothing to count yet.
    Connect,
    /// Receiving git's objects, counted one by one.
    Objects,
    /// Writing the work tree, counted in files.
    Checkout,
    /// Downloading the large files, counted in bytes.
    Files,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum CloneState {
    Running,
    /// Cut off: the next attempt starts after a pause, where the last one stopped.
    Waiting,
    Done,
    Failed,
}

/// One clone; `total` is 0 while the phase's size is unknown, `attempt` counts from 1.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CloneJob {
    /// The workspace it makes, which names the job.
    pub name: String,
    pub state: CloneState,
    pub phase: ClonePhase,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub done: u64,
    #[cfg_attr(feature = "ts", ts(type = "number"))]
    pub total: u64,
    pub attempt: u32,
    pub error: Option<String>,
}

/// How long a cut-off clone waits before attempt `n + 1`, in seconds; none once it has had its tries.
#[must_use]
pub fn clone_retry_after(attempt: u32) -> Option<u64> {
    const WAITS: [u64; 5] = [2, 5, 15, 30, 60];
    WAITS.get(attempt.checked_sub(1)? as usize).copied()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_clone_waits_longer_each_time_then_gives_up() {
        assert_eq!(clone_retry_after(1), Some(2));
        assert_eq!(clone_retry_after(5), Some(60));
        assert_eq!(clone_retry_after(6), None);
        assert_eq!(clone_retry_after(0), None);
    }
}
