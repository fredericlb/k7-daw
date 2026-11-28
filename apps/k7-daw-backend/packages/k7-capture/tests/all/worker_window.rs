//! worker_window.rs — a scan against a verb's window: a release the worker has not read yet, a window held at the start.
//! What a reader gets wrong: a race is a hook or a sleeping write closure, never a bet on timing; each test fails without its fix.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use k7_capture::capture::Options;
use k7_capture::worker::{Window, spawn};

use crate::rig::{MemBaseline, files, put, settler};
use crate::support::Scratch;
use crate::worker::{BACKSTOP, Bed, Fake, Rec, deps};

#[tokio::test(flavor = "multi_thread")]
async fn a_window_closed_behind_the_workers_back_still_makes_the_next_scan_sweep_whole() {
    let b = Bed::new("w-closed", false, None).await;
    let win = b.h.window().clone();
    let root = b.root.clone();
    // Only the window moves: the worker never reads a release, as when a flush wins the race against it.
    b.h.run(move |_| {
        win.hold();
        put(&root, "b.md", "the verb's file");
        win.release_for_test("verb");
    })
    .await
    .unwrap();
    put(&b.root, "a.md", "a");
    b.fake.report(&["a.md"]);
    b.until("a batch", |b| !b.batches().is_empty()).await;
    b.quiescent().await;
    let all = b.batches();
    assert_eq!(all.len(), 1, "one verb is one batch");
    assert_eq!(all[0]["label"], "verb");
    assert_eq!(files(&all.first().cloned()), ["a.md", "b.md"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_window_held_before_the_spawn_holds_the_baseline_diff_back_into_one_labelled_batch() {
    let dir = Scratch::new("w-first");
    let root = dir.at("ws");
    put(&root, "a.md", "changed while down");
    let (fake, rec) = (Fake::new(), Arc::new(Rec::default()));
    let mut d = deps(&fake, &rec, false, None);
    d.baseline = MemBaseline::of(&[("a.md", "as the room had it")]).arc();
    let win = Arc::new(Window::default());
    win.hold();
    let h = spawn(Options::new(&root, "w-first", settler()), d, win.clone())
        .await
        .unwrap();
    put(&root, "b.md", "the verb's file");
    h.run(|_| ()).await.unwrap();
    assert!(
        rec.batches.lock().unwrap().is_empty(),
        "the baseline was diffed inside a window"
    );
    h.release("verb");
    let t0 = Instant::now();
    while rec.batches.lock().unwrap().is_empty() {
        assert!(t0.elapsed() < BACKSTOP, "no batch after the release");
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    tokio::time::sleep(Duration::from_millis(150)).await;
    let all = rec.batches.lock().unwrap().clone();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0]["label"], "verb");
    assert_eq!(files(&all.first().cloned()), ["a.md", "b.md"]);
    h.stop().await;
}

static FAIL_ONCE: AtomicBool = AtomicBool::new(true);

fn id_fails_once() -> std::io::Result<String> {
    if FAIL_ONCE.swap(false, Ordering::SeqCst) {
        return Err(std::io::Error::other("no id this time"));
    }
    k7_capture::disk::uuid_v4()
}

#[tokio::test(flavor = "multi_thread")]
async fn a_baseline_scan_that_fails_is_noted_and_the_first_sweep_sends_the_edit() {
    let dir = Scratch::new("w-base-fail");
    let root = dir.at("ws");
    put(&root, "a.md", "changed while down");
    let (fake, rec) = (Fake::new(), Arc::new(Rec::default()));
    let mut d = deps(&fake, &rec, true, None);
    d.baseline = MemBaseline::of(&[("a.md", "as the room had it")]).arc();
    let mut o = Options::new(&root, "w-base-fail", settler());
    o.new_id = id_fails_once;
    let h = spawn(o, d, Arc::new(Window::default())).await.unwrap();
    let t0 = Instant::now();
    while rec.batches.lock().unwrap().is_empty() {
        assert!(
            t0.elapsed() < BACKSTOP,
            "the edit was lost with the failed scan"
        );
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let notes = rec.notes.lock().unwrap().clone();
    assert!(
        notes.iter().any(|n| n.contains("no id this time")),
        "the failure was not said: {notes:?}"
    );
    assert_eq!(
        files(&rec.batches.lock().unwrap().first().cloned()),
        ["a.md"]
    );
    h.stop().await;
}
