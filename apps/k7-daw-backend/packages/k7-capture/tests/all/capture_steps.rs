//! capture_steps.rs — what C3 asks of the capture: a scan that changes nothing until committed, no link followed as a
//! scope or a parent folder, a batch id that fails leaving its edits.
//! What a reader gets wrong: each test fails without its fix; a host that refuses links or modes returns early inside.

use std::io::{self, ErrorKind};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use k7_capture::capture::{Baseline, DIRTY_SWEEP, LiveCapture, Options};

use crate::rig::{Rig, age, bytes, files, get, put, settler};
use crate::support::{Scratch, link};
use serde_json::Value;

/// A scan of only the named paths, committed.
fn named(r: &mut Rig, rels: &[&str]) -> Option<Value> {
    let rels: Vec<String> = rels.iter().map(|r| r.to_string()).collect();
    let step = r.cap.step_files(&rels).unwrap();
    r.cap.commit(step).unwrap()
}

/// A folder outside the workspace holding `o.md`, and links into it from the workspace.
fn outside(r: &Rig) -> Option<String> {
    let out = r.dir.at("outside");
    std::fs::create_dir_all(&out).unwrap();
    std::fs::write(format!("{out}/o.md"), "outside").unwrap();
    let ok = link(&out, &format!("{}/dir-link", r.root), true)
        && link(
            &format!("{out}/o.md"),
            &format!("{}/file-link.md", r.root),
            false,
        );
    ok.then_some(out)
}

#[test]
fn a_link_that_is_the_scope_is_never_walked() {
    let mut r = Rig::started("scope-link", &[("keep.md", "k")], false);
    let Some(out) = outside(&r) else { return };
    assert!(
        r.touched(&["dir-link", "file-link.md", "dir-link/o.md"])
            .is_none()
    );
    assert!(named(&mut r, &["dir-link", "file-link.md"]).is_none());
    assert_eq!(r.cap.text_files(), ["keep.md"]);
    assert!(r.sweep().is_none());
    assert_eq!(get(&out, "o.md"), "outside");
}

#[test]
fn a_scope_that_climbs_or_sits_under_a_file_reads_nothing_and_says_nothing() {
    let mut r = Rig::started("scope-climb", &[("a.md", "a")], false);
    put(&r.dir.at(""), "outside.md", "x");
    assert!(named(&mut r, &["../outside.md", "a.md/inner"]).is_none());
    // Below a file is gone, not a failure; a climbing scope is said once.
    let notes = r.cap.take_notes();
    assert_eq!(notes.len(), 1, "{notes:?}");
    assert!(notes[0].contains("../outside.md"));
}

#[test]
fn a_write_through_a_linked_folder_is_refused_and_lands_nowhere() {
    let mut r = Rig::started("write-link", &[], false);
    let Some(out) = outside(&r) else { return };
    std::fs::write(format!("{out}/y.md"), "y").unwrap();
    let e = r.cap.land("dir-link/x.md", Some(b"t")).unwrap_err();
    assert_eq!(e.kind(), ErrorKind::InvalidInput);
    assert!(!std::path::Path::new(&format!("{out}/x.md")).exists());
    assert!(r.cap.land("dir-link/y.md", None).is_err());
    assert_eq!(get(&out, "y.md"), "y");
    assert!(r.cap.text_files().is_empty());
}

#[test]
fn a_scan_changes_nothing_until_committed_and_an_abort_gives_it_back() {
    let mut r = Rig::started("step", &[], true);
    put(&r.root, "a.md", "a");
    put(&r.root, "take.wav", bytes(256, 1));
    age(&r.root, "take.wav", 10);
    r.cap.touch("a.md");
    r.cap.touch("take.wav");
    let step = r.cap.step_flush(false).unwrap();
    assert!(!step.is_empty());
    r.cap.abort(step);
    assert!(r.cap.text_files().is_empty());
    // The dirty paths came back: the same flush finds both files.
    let step = r.cap.step_flush(false).unwrap();
    let b = r.cap.commit(step).unwrap();
    assert_eq!(files(&b), ["a.md", "take.wav"]);
    assert_eq!(r.cap.text_files().len(), 2);
}

#[test]
fn past_a_threshold_of_dirty_paths_one_sweep_runs_and_finds_what_nobody_reported() {
    let mut r = Rig::started("threshold", &[("quiet.md", "q")], false);
    for i in 0..=DIRTY_SWEEP {
        r.cap.touch(&format!("none/{i}.md"));
    }
    put(&r.root, "quiet.md", "changed");
    assert_eq!(files(&r.quiet()), ["quiet.md"]);
}

struct Flaky;

impl Baseline for Flaky {
    fn files(&self) -> io::Result<Vec<String>> {
        Ok(vec!["a.md".into(), "b.md".into()])
    }

    fn get(&self, file: &str) -> io::Result<Option<String>> {
        match file {
            "a.md" => Ok(Some("a".into())),
            _ => Err(io::Error::new(ErrorKind::PermissionDenied, "locked")),
        }
    }
}

#[test]
fn a_prepare_that_fails_leaves_no_half_built_ledger() {
    let mut r = Rig::new("half", &[("a.md", "a"), ("b.md", "b")], false);
    assert!(r.cap.prepare(Some(Arc::new(Flaky))).is_err());
    assert!(r.cap.text_files().is_empty());
    assert!(r.cap.take_batches().is_empty());
}

static ID_FAILS: AtomicBool = AtomicBool::new(true);

fn id_fails_once() -> io::Result<String> {
    if ID_FAILS.swap(false, Ordering::SeqCst) {
        return Err(io::Error::other("no randomness"));
    }
    k7_capture::disk::uuid_v4()
}

#[test]
fn a_batch_whose_id_cannot_be_made_leaves_its_edits_for_the_next_scan() {
    let dir = Scratch::new("id-fails");
    let root = dir.at("ws");
    put(&root, "a.md", "a");
    let mut o = Options::new(&root, "id-fails", settler());
    o.new_id = id_fails_once;
    let mut cap = LiveCapture::new(o);
    cap.start(None).unwrap();
    put(&root, "a.md", "edited");
    cap.touch("a.md");
    assert!(cap.flush_now(false).is_err());
    // The ledger still holds the old text, so the sweep a failed step asks for finds the edit.
    cap.step_failed(&io::Error::other("no randomness"));
    let batch = cap.flush_now(true).unwrap();
    assert_eq!(files(&batch), ["a.md"]);
}
