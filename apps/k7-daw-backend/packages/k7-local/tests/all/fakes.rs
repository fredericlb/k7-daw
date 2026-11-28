//! fakes.rs — `k7-fake-supervisor` leaves with the test that started it, even in a mode that never reads its
//! stdin again, and the engine it spawns watches the same test.

#![cfg(unix)]

use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const FAKE: &str = env!("CARGO_BIN_EXE_k7-fake-supervisor");

#[cfg(unix)]
#[test]
fn a_hanging_fake_supervisor_leaves_with_its_owner() {
    use std::io::Write;
    let mut owner = Command::new("sleep").arg("60").spawn().unwrap();
    let mut fake = Command::new(FAKE)
        .env("K7_TEST_OWNER_PID", owner.id().to_string())
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let mut stdin = fake.stdin.take().unwrap();
    writeln!(stdin, r#"{{"cmd":"closein"}}"#).unwrap();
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
