//! test_owner.rs — for the test fakes alone: a fake engine or supervisor leaves when the test that started it is
//! gone, so a killed or panicking test run leaves no process behind for days.
//! What a reader gets wrong: the owner is `$K7_TEST_OWNER_PID` when set (a fake two levels down watches the
//! test, not its own parent), else the parent; the production engine never calls this, it is adoptable.

use std::time::Duration;

/// The variable naming the test process every fake under it watches.
pub const OWNER_VAR: &str = "K7_TEST_OWNER_PID";

/// Exit when the owner is gone, watched from a thread every half second; the owner's pid, to hand to children.
pub fn exit_with_owner() -> Option<u32> {
    let named = std::env::var(OWNER_VAR).ok().and_then(|v| v.parse().ok());
    let owner = named.or_else(parent)?;
    if gone(owner, named.is_some()) {
        std::process::exit(0);
    }
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(500));
            if gone(owner, named.is_some()) {
                std::process::exit(0);
            }
        }
    });
    Some(owner)
}

#[cfg(unix)]
fn parent() -> Option<u32> {
    Some(std::os::unix::process::parent_id())
}

#[cfg(not(unix))]
fn parent() -> Option<u32> {
    None
}

/// A parent is gone once this process is reparented (to init when its parent left before we looked).
fn gone(owner: u32, named: bool) -> bool {
    #[cfg(unix)]
    if !named {
        return owner == 1 || std::os::unix::process::parent_id() != owner;
    }
    let _ = named;
    !crate::pidfile::alive(owner)
}
