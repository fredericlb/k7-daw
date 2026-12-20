//! instruments_files.rs — an instrument that is a manifest of files rather than an archive: the manifest read and
//! refused, each file checked against its git blob SHA-1 as it lands, a cut install taken up without fetching again
//! what had landed, the SFZ references a manifest is built from, and every k7-core module that names a family
//! naming a program its manifest holds.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use k7_supervisor::instruments::{self, File, Instrument, Phase, sfz};

use crate::blob_server::{Answer, Blobs, serve_blobs};
use crate::scratch::Scratch;

const WAIT: Duration = Duration::from_secs(5);

fn blob_sha1(body: &[u8]) -> String {
    let dir = Scratch::new("insf-sha1");
    let p = dir.path().join("b");
    std::fs::write(&p, body).unwrap();
    instruments::git_blob_sha1(&p)
}

fn manifest_of(base: &str, files: &[(&str, &[u8])]) -> String {
    let mut text = format!("base\t{base}\n");
    for (path, body) in files {
        text.push_str(&format!("{}\t{}\t{path}\n", blob_sha1(body), body.len()));
    }
    text
}

/// A family served at `/c/` from `bodies`, which a test may change between two tries.
async fn strings(bodies: Arc<Mutex<HashMap<String, Vec<u8>>>>) -> (Blobs, String) {
    let server = serve_blobs(move |a| match bodies.lock().unwrap().get(&a.path) {
        Some(b) => Answer::ok(b.clone()),
        None => Answer::status(404),
    })
    .await;
    let base = format!("{}/c/", server.origin);
    (server, base)
}

#[test]
fn a_blob_hashes_as_git_hashes_it() {
    assert_eq!(
        blob_sha1(b"hello\n"),
        "ce013625030ba8dba906f756967f9e9ca394464a"
    );
}

#[test]
fn a_path_is_joined_to_the_base_segment_by_segment() {
    let url =
        instruments::file_url("https://raw.example.org/o/r/abc/", "Brass/F Horn/A#1.wav").unwrap();
    assert_eq!(
        url,
        "https://raw.example.org/o/r/abc/Brass/F%20Horn/A%231.wav"
    );
}

#[test]
fn a_manifest_is_read_and_a_bad_one_refused() {
    let sha = "a".repeat(40);
    let m = instruments::parse_manifest(&format!(
        "base\thttps://x.org/c/\n{sha}\t12\tStrings/a b.wav\n"
    ))
    .unwrap();
    assert_eq!(m.base, "https://x.org/c/");
    assert_eq!(
        m.files,
        vec![File {
            path: "Strings/a b.wav".into(),
            bytes: 12,
            sha1: sha.clone()
        }]
    );
    for bad in [
        format!("{sha}\t12\ta.wav\n"),
        "base\tftp://x.org/c/\n".into(),
        "base\thttps://x.org/c\n".into(),
        "base\thttps://x.org/c/\nabc\t12\ta.wav\n".into(),
        format!("base\thttps://x.org/c/\n{sha}\tbig\ta.wav\n"),
        format!("base\thttps://x.org/c/\n{sha}\t12\t../a.wav\n"),
    ] {
        assert!(instruments::parse_manifest(&bad).is_err(), "{bad}");
    }
}

#[tokio::test]
async fn every_file_is_fetched_checked_and_moved_into_place_with_the_marker_last() {
    let dir = Scratch::new("insf-install");
    let bodies = Arc::new(Mutex::new(HashMap::from([
        (
            "/c/Violins.sfz".to_string(),
            b"<region> sample=Strings/a.wav".to_vec(),
        ),
        ("/c/Strings/a.wav".to_string(), vec![7u8; 3000]),
    ])));
    let (_server, base) = strings(bodies).await;
    let manifest = manifest_of(
        &base,
        &[
            ("Violins.sfz", b"<region> sample=Strings/a.wav"),
            ("Strings/a.wav", &[7u8; 3000]),
        ],
    );
    let i = instruments::instrument_of("vsco-strings", "VSCO Strings", &manifest);
    assert_eq!(i.bytes, 3000 + 29);
    let mut progress = Vec::new();
    instruments::install(dir.path(), &i, WAIT, |p| progress.push(p))
        .await
        .unwrap();
    assert!(instruments::installed(dir.path(), &i));
    assert_eq!(
        std::fs::read(dir.path().join("vsco-strings/Strings/a.wav"))
            .unwrap()
            .len(),
        3000
    );
    assert_eq!(
        std::fs::read_to_string(dir.path().join("vsco-strings/.k7-archive")).unwrap(),
        format!("{}\n", instruments::sha256_of_bytes(manifest.as_bytes()))
    );
    assert!(!dir.path().join("vsco-strings.files").exists());
    assert!(
        progress
            .iter()
            .all(|p| p.total == i.bytes && p.received <= i.bytes)
    );
    assert_eq!(progress.last().unwrap().phase, Phase::Unpacking);
}

#[tokio::test]
async fn a_file_that_changed_is_refused_and_the_next_try_fetches_only_what_is_missing() {
    let dir = Scratch::new("insf-resume");
    let sfz: &[u8] = b"<region> sample=Strings/a.wav";
    let bodies = Arc::new(Mutex::new(HashMap::from([
        ("/c/Violins.sfz".to_string(), sfz.to_vec()),
        (
            "/c/Strings/a.wav".to_string(),
            b"not the pinned one".to_vec(),
        ),
    ])));
    let (server, base) = strings(bodies.clone()).await;
    let i = instruments::instrument_of(
        "s",
        "S",
        &manifest_of(&base, &[("Violins.sfz", sfz), ("Strings/a.wav", b"pinned")]),
    );
    let err = instruments::install(dir.path(), &i, WAIT, |_| {})
        .await
        .unwrap_err();
    assert!(
        err.contains("Strings/a.wav") && err.contains("refused"),
        "{err}"
    );
    assert!(!instruments::installed(dir.path(), &i));
    assert!(!dir.path().join("s.files/Strings/a.wav.part").exists());
    bodies
        .lock()
        .unwrap()
        .insert("/c/Strings/a.wav".into(), b"pinned".to_vec());
    instruments::install(dir.path(), &i, WAIT, |_| {})
        .await
        .unwrap();
    assert!(instruments::installed(dir.path(), &i));
    // The program had landed at the first try: only the refused file is asked for again.
    assert_eq!(server.to("/c/Violins.sfz").len(), 1);
    assert_eq!(server.to("/c/Strings/a.wav").len(), 2);
}

#[test]
fn a_removal_takes_the_staging_folder_too() {
    let dir = Scratch::new("insf-remove");
    let i = Instrument {
        name: "s".into(),
        label: "S".into(),
        url: String::new(),
        sha256: String::new(),
        bytes: 1,
        files: Vec::new(),
    };
    std::fs::create_dir_all(dir.path().join("s.files/Strings")).unwrap();
    instruments::remove(dir.path(), &i).unwrap();
    assert!(!dir.path().join("s.files").exists());
}

#[test]
fn a_program_names_its_samples_under_its_default_path() {
    let text = "<control>\ndefault_path=Strings\\Violin Section\\susVib\\\n<region> sample=LLVln_A#3 v1.wav lokey=57 hikey=59 // a note\n<region>sample=LLVln_A#3 v1.wav\n<region> sample=*sine\n";
    assert_eq!(
        sfz::sample_refs(text).unwrap(),
        vec!["Strings/Violin Section/susVib/LLVln_A#3 v1.wav".to_string()]
    );
    assert!(sfz::sample_refs("#include \"other.sfz\"\n").is_err());
}

#[test]
fn a_family_takes_only_the_programs_that_play_from_it() {
    let f = |p: &str| File {
        path: p.into(),
        bytes: 1,
        sha1: "b".repeat(40),
    };
    let tree = vec![
        f("Violin.sfz"),
        f("Strings/v.wav"),
        f("Tuba.sfz"),
        f("Brass/t.wav"),
    ];
    let programs = vec![
        (
            "Tuba.sfz".to_string(),
            "<region> sample=Brass/t.wav".to_string(),
        ),
        (
            "Violin.sfz".to_string(),
            "<region> sample=Strings/v.wav".to_string(),
        ),
    ];
    let text = sfz::family_manifest(&tree, &programs, "Strings", "https://x.org/c/").unwrap();
    let m = instruments::parse_manifest(&text).unwrap();
    assert_eq!(
        m.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(),
        ["Strings/v.wav", "Violin.sfz"]
    );
    let missing = vec![(
        "Violin.sfz".to_string(),
        "<region> sample=Strings/gone.wav".to_string(),
    )];
    assert!(
        sfz::family_manifest(&tree, &missing, "Strings", "https://x.org/c/")
            .unwrap_err()
            .contains("gone.wav")
    );
}

fn modules_naming(dir: &Path, out: &mut Vec<(String, String)>) {
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        let p = entry.path();
        if p.is_dir() {
            modules_naming(&p, out);
        } else if p.file_name().is_some_and(|n| n == "module.k7x") {
            let text = std::fs::read_to_string(&p).unwrap();
            for part in text.split("\"@instruments/").skip(1) {
                let reference = part.split('"').next().unwrap_or_default();
                out.push((p.display().to_string(), reference.to_string()));
            }
        }
    }
}

#[test]
fn every_module_that_names_a_family_names_a_program_its_manifest_holds() {
    let core = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../../k7-core/modules");
    let mut refs = Vec::new();
    modules_naming(&core, &mut refs);
    let mut checked = 0;
    for (module, reference) in refs {
        let (name, file) = reference.split_once('/').unwrap();
        let i = instruments::find(name).unwrap_or_else(|| panic!("{module}: no instrument {name}"));
        if i.files.is_empty() {
            continue;
        }
        assert!(
            i.files.iter().any(|f| f.path == file),
            "{module}: {file} is not in {name}'s manifest"
        );
        checked += 1;
    }
    assert!(checked > 0, "no module names a VSCO family");
}
