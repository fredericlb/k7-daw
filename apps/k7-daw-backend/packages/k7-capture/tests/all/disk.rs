//! disk.rs — what a workspace's capture keeps on disk: the replica's id, the batch log and the blob index, each as the
//! TypeScript writes it, and each unreadable file an error, never absent (2102).
//! What a reader gets wrong: "unreadable" is staged with a folder where a file belongs, which fails to read on every host.

use std::io::ErrorKind;

use indexmap::IndexMap;
use k7_capture::disk::{LOG_CEILING, LiveLog, replica_id};
use k7_capture::index::BlobIndex;
use k7_capture::ledger::Known;
use serde_json::json;

use crate::support::{Scratch, lock, unlock};

#[test]
fn the_replica_id_is_made_once_and_never_made_over_an_unreadable_one() {
    let dir = Scratch::new("id");
    let home = dir.at("home");
    let id = replica_id(&home).unwrap();
    assert_eq!(id.len(), 36);
    assert_eq!(replica_id(&home).unwrap(), id);
    // The TypeScript reads it trimmed, so a file ending in a newline is the same id.
    std::fs::write(format!("{home}/.sync/replica-id"), "abc\n").unwrap();
    assert_eq!(replica_id(&home).unwrap(), "abc");
    // A folder in its place cannot be read: no id is made over it (2102).
    let locked = dir.at("locked");
    std::fs::create_dir_all(format!("{locked}/.sync/replica-id")).unwrap();
    assert!(replica_id(&locked).is_err());
    assert!(
        std::fs::metadata(format!("{locked}/.sync/replica-id"))
            .unwrap()
            .is_dir()
    );
}

#[test]
fn a_locked_id_is_never_written_over() {
    let dir = Scratch::new("locked");
    let home = dir.at("home");
    let id = replica_id(&home).unwrap();
    let file = format!("{home}/.sync/replica-id");
    // Where the host cannot lock a file, the case has nothing to stage.
    if !lock(&file) {
        return;
    }
    assert!(replica_id(&home).is_err());
    unlock(&file);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), id);
}

#[test]
fn an_id_that_is_there_and_makes_no_sense_is_an_error_naming_it() {
    let dir = Scratch::new("nonsense");
    let home = dir.at("home");
    std::fs::create_dir_all(format!("{home}/.sync")).unwrap();
    for text in ["", " \n"] {
        std::fs::write(format!("{home}/.sync/replica-id"), text).unwrap();
        let e = replica_id(&home).unwrap_err();
        assert!(e.to_string().starts_with("replica-id"), "{e}");
        assert_eq!(
            std::fs::read_to_string(format!("{home}/.sync/replica-id")).unwrap(),
            text
        );
    }
}

#[test]
fn the_log_appends_rotates_once_and_tails() {
    let dir = Scratch::new("log");
    let log = LiveLog::new(&dir.at("log"));
    assert!(log.tail(5.0).unwrap().is_empty());
    for i in 0..4 {
        log.append(&json!({ "id": format!("b{i}"), "local": i + 1 }))
            .unwrap();
    }
    let file = std::fs::read_to_string(dir.at("log/batches.jsonl")).unwrap();
    assert_eq!(file.lines().count(), 4);
    assert!(file.starts_with("{\"id\":\"b0\",\"local\":1}\n"));
    assert_eq!(
        log.tail(2.0)
            .unwrap()
            .iter()
            .map(|b| b["id"].as_str().unwrap().to_string())
            .collect::<Vec<_>>(),
        ["b2", "b3"]
    );
    // Past the ceiling the file moves aside and a new one starts.
    std::fs::OpenOptions::new()
        .write(true)
        .open(dir.at("log/batches.jsonl"))
        .unwrap()
        .set_len(LOG_CEILING + 1)
        .unwrap();
    log.append(&json!({ "id": "after" })).unwrap();
    assert_eq!(
        std::fs::metadata(dir.at("log/batches.1.jsonl"))
            .unwrap()
            .len(),
        LOG_CEILING + 1
    );
    assert_eq!(
        std::fs::read_to_string(dir.at("log/batches.jsonl")).unwrap(),
        "{\"id\":\"after\"}\n"
    );
}

#[test]
fn a_log_that_cannot_be_read_or_parsed_is_an_error() {
    let dir = Scratch::new("badlog");
    std::fs::create_dir_all(dir.at("a/batches.jsonl")).unwrap();
    assert!(LiveLog::new(&dir.at("a")).tail(5.0).is_err());
    std::fs::create_dir_all(dir.at("b")).unwrap();
    std::fs::write(dir.at("b/batches.jsonl"), "{\"id\":1}\nnot json\n").unwrap();
    assert_eq!(
        LiveLog::new(&dir.at("b")).tail(5.0).unwrap_err().kind(),
        ErrorKind::InvalidData
    );
}

fn known(stamp: &str, hash: &str, r#ref: Option<&str>) -> Known {
    Known {
        stamp: stamp.into(),
        hash: hash.into(),
        text: None,
        r#ref: r#ref.map(String::from),
    }
}

#[test]
fn the_index_keeps_settled_stamps_only_and_writes_nothing_twice() {
    let dir = Scratch::new("index");
    let file = dir.at("log/blob-index.json");
    let blob_ref = format!("\u{0}k7fs-blob {} 12\n", "a".repeat(64));
    let mut ledger: IndexMap<String, Known> = IndexMap::new();
    ledger.insert("song.k7x".into(), known("10:1000", "h1", None));
    ledger.insert("take.wav".into(), known("12:1000", "h2", Some(&blob_ref)));
    ledger.insert("fresh.txt".into(), known("5:9500", "h3", None));
    ledger.insert("odd".into(), known("9:1000", "h5", Some("not a ref")));
    ledger.insert("nostamp".into(), known("", "h6", None));
    let mut index = BlobIndex::open(&file);
    index.save(&ledger, 10_000.0).unwrap();
    let want = format!(
        "{{\"files\":{{\"take.wav\":{{\"stamp\":\"12:1000\",\"hash\":\"{}\",\"size\":12}}}},\"texts\":{{\"song.k7x\":{{\"stamp\":\"10:1000\",\"hash\":\"h1\"}}}}}}",
        "a".repeat(64)
    );
    assert_eq!(std::fs::read_to_string(&file).unwrap(), want);
    // Nothing moved: the file is not written again.
    std::fs::remove_file(&file).unwrap();
    index.save(&ledger, 10_000.0).unwrap();
    assert!(!std::path::Path::new(&file).exists());
    assert_eq!(index.get("take.wav", "12:1000").unwrap().size, 12.0);
    assert!(index.get("take.wav", "12:1001").is_none());
    assert_eq!(index.text_hash("song.k7x", "10:1000"), Some("h1"));
    assert!(index.text_hash("fresh.txt", "5:9500").is_none());
}

#[test]
fn an_index_that_does_not_parse_is_empty() {
    let dir = Scratch::new("torn");
    let file = dir.at("blob-index.json");
    std::fs::write(&file, "{\"files\":{\"a\":").unwrap();
    let index = BlobIndex::open(&file);
    assert!(index.get("a", "1:1").is_none());
    std::fs::write(
        &file,
        "{\"files\":{\"a\":{\"stamp\":\"1:1\",\"hash\":\"x\",\"size\":3}},\"texts\":{}}",
    )
    .unwrap();
    assert_eq!(BlobIndex::open(&file).get("a", "1:1").unwrap().hash, "x");
}
