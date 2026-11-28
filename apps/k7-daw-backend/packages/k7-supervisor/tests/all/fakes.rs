//! fakes.rs — the test engines leave with the test that started them: a fake whose parent is gone, or whose
//! `$K7_TEST_OWNER_PID` is gone, exits within a few seconds instead of listening for days.

use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use k7_supervisor::pidfile;

use crate::supervisor::free_port;

fn dies_within(pid: u32, secs: u64) -> bool {
    let end = Instant::now() + Duration::from_secs(secs);
    while Instant::now() < end {
        if !pidfile::alive(pid) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    false
}

/// `bin <port>` started by a shell that exits at once, so the fake is orphaned; its pid.
#[cfg(unix)]
fn orphaned(bin: &str) -> u32 {
    let out = Command::new("sh")
        .args(["-c", "\"$0\" \"$1\" >/dev/null 2>&1 & echo $!", bin])
        .arg(free_port().to_string())
        .env_remove("K7_TEST_OWNER_PID")
        .output()
        .unwrap();
    String::from_utf8_lossy(&out.stdout).trim().parse().unwrap()
}

#[cfg(unix)]
#[test]
fn an_orphaned_fake_engine_leaves() {
    for bin in [
        env!("CARGO_BIN_EXE_k7-fake-engine"),
        env!("CARGO_BIN_EXE_k7-ws-engine"),
    ] {
        let pid = orphaned(bin);
        assert!(dies_within(pid, 5), "{bin} outlived its parent");
    }
}

#[cfg(unix)]
#[test]
fn a_fake_engine_leaves_with_the_owner_it_was_named() {
    let mut owner = Command::new("sleep").arg("60").spawn().unwrap();
    let mut fake = Command::new(env!("CARGO_BIN_EXE_k7-fake-engine"))
        .arg(free_port().to_string())
        .env("K7_TEST_OWNER_PID", owner.id().to_string())
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    std::thread::sleep(Duration::from_millis(700));
    assert!(
        fake.try_wait().unwrap().is_none(),
        "alive while its owner is"
    );
    owner.kill().unwrap();
    owner.wait().unwrap();
    let end = Instant::now() + Duration::from_secs(5);
    while fake.try_wait().unwrap().is_none() {
        assert!(Instant::now() < end, "the fake outlived its owner");
        std::thread::sleep(Duration::from_millis(50));
    }
}
