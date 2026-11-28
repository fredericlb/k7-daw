//! blob.rs — a blob ref's spelling and parse (1114). What a reader gets wrong: a ref ends with a newline and starts with a NUL, and size is a JS number.

use k7_replica::blob::{BlobId, blob_ref, is_blob_hash, parse_blob_ref};

const H1: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

#[test]
fn a_ref_round_trips_and_refuses_what_is_not_one() {
    let r = blob_ref(H1, 1234).unwrap();
    assert!(r.starts_with('\0'));
    assert_eq!(
        parse_blob_ref(Some(&r)),
        Some(BlobId {
            hash: H1.into(),
            size: 1234.0
        })
    );
    assert_eq!(parse_blob_ref(Some("plugin: mixer\n")), None);
    assert_eq!(parse_blob_ref(None), None);
    assert_eq!(parse_blob_ref(Some(&format!("{r}x"))), None);
    assert_eq!(
        parse_blob_ref(Some(&format!("\0k7fs-blob {} 1\n", "g".repeat(64)))),
        None
    );
    assert!(blob_ref("abc", 1).is_err());
}

#[test]
fn what_is_not_a_hash_or_not_a_ref() {
    assert!(is_blob_hash(H1));
    assert!(!is_blob_hash(&"a".repeat(63)));
    assert!(!is_blob_hash(&"A".repeat(64)));
    assert!(blob_ref(&"A".repeat(64), 1).is_err());
    let at = |tail: &str| parse_blob_ref(Some(&format!("\0k7fs-blob {tail}")));
    assert_eq!(
        at(&format!("{H1} 01\n")),
        Some(BlobId {
            hash: H1.into(),
            size: 1.0
        })
    );
    assert!(
        at(&format!("{H1} {}\n", "9".repeat(400)))
            .unwrap()
            .size
            .is_infinite()
    );
    assert_eq!(at(&format!("{H1} 1")), None);
    assert_eq!(at(&format!("{} 1\n", "a".repeat(63))), None);
    assert_eq!(at(&format!("{H1} -1\n")), None);
}
