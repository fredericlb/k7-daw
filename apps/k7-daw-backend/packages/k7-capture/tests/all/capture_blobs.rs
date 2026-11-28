//! capture_blobs.rs — the capture's binaries: captured once settled as their blob ref, no copy of their bytes kept, and the
//! index that spares a re-hash (`liveCapture.test.ts`'s binaries). What a reader gets wrong: the index only spares a start.

use k7_capture::hash::sha256_bytes;
use k7_js::number::text_hash;
use k7_replica::blob::blob_ref;
use serde_json::json;

use crate::rig::{Rig, age, bytes, files, ops, put};

fn reference(data: &[u8]) -> String {
    let id = sha256_bytes(data);
    blob_ref(&id.hash, data.len() as u64).unwrap()
}

/// A written binary, settled and swept into a batch.
fn sent(r: &mut Rig, rel: &str, data: &[u8]) -> serde_json::Value {
    put(&r.root, rel, data);
    assert!(r.touched_now(&[rel]).is_none(), "young");
    r.clock.advance(100.0);
    r.cap.on_young();
    r.quiet().expect("the settled binary")
}

/// What a history's first entry would hold of `rel`.
fn held(r: &mut Rig, rel: &str) -> String {
    let all = r.cap.texts().unwrap();
    all.into_iter().find(|(f, _)| f == rel).unwrap().1
}

#[test]
fn a_written_audio_file_is_sent_once_settled_with_no_copy_kept_and_named_on_removal() {
    let mut r = Rig::started("wav", &[], true);
    let data = bytes(4096, 7);
    let b = sent(&mut r, "take.wav", &data);
    let rf = reference(&data);
    assert_eq!(
        ops(&b),
        vec![json!({ "kind": "text", "file": "take.wav", "text": rf, "was": null })]
    );
    let kept: Vec<_> = std::fs::read_dir(&r.state)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(kept, ["blob-index.json"], "the capture keeps no bytes");
    std::fs::remove_file(format!("{}/take.wav", r.root)).unwrap();
    let b = r.touched(&["take.wav"]).unwrap();
    assert_eq!(
        ops(&b),
        vec![json!({ "kind": "remove", "file": "take.wav", "was": text_hash(&rf) })]
    );
}

#[test]
fn an_unchanged_binary_is_known_at_the_next_start_by_the_hash_it_kept() {
    let mut r = Rig::started("index", &[], true);
    r.cap.stop();
    let data = bytes(4096, 11);
    put(&r.root, "old.wav", &data);
    age(&r.root, "old.wav", 60);
    r.reopen();
    r.cap.start(None).unwrap();
    r.reopen();
    let index = format!("{}/blob-index.json", r.state);
    let mut saved: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&index).unwrap()).unwrap();
    assert_eq!(saved["files"]["old.wav"]["hash"], sha256_bytes(&data).hash);
    // A hash only the index could have given proves the file was not hashed again.
    let fake = "f".repeat(64);
    saved["files"]["old.wav"]["hash"] = json!(fake);
    std::fs::write(&index, saved.to_string()).unwrap();
    r.fresh();
    r.cap.start(None).unwrap();
    assert_eq!(
        held(&mut r, "old.wav"),
        blob_ref(&fake, data.len() as u64).unwrap()
    );
    // A file whose stamp moved is hashed afresh.
    age(&r.root, "old.wav", 30);
    r.reopen();
    r.cap.start(None).unwrap();
    assert_eq!(held(&mut r, "old.wav"), reference(&data));
}

#[test]
fn a_large_text_that_is_not_k7x_travels_as_its_blob_ref() {
    let mut r = Rig::started("amp", &[], true);
    let model = format!("{{\"weights\":[{}]}}", vec!["0.125"; 40_000].join(","));
    assert!(model.len() > 128 * 1024);
    let b = sent(&mut r, "amp.json", model.as_bytes());
    assert_eq!(files(&Some(b.clone())), ["amp.json"]);
    assert_eq!(ops(&b)[0]["text"], reference(model.as_bytes()));
}
