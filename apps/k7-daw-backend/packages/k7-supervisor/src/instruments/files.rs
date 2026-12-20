//! files.rs — an instrument that is a SUBSET of a repository at one commit, fetched file by file: VSCO 2 CE is
//! 3.2 GB whole and a musician who wants its strings should not pay for its brass. Its manifest lists every file
//! with its size and git blob SHA-1, so each file is checked as it lands and the manifest's own SHA-256 is the
//! marker. What a reader gets wrong: a file in the staging folder is trusted, since it is renamed there only
//! once verified; the `.part` beside it is what a cut transfer resumes (`docs/instruments.md`).

use std::path::Path;
use std::time::Duration;

use sha1::{Digest, Sha1};
use url::Url;

use super::install::{Phase, Progress};
use super::store::{MARKER, escapes};
use super::{Instrument, sha256_of_bytes};

/// One file of a manifest: where it sits in the repository, its size and its git blob SHA-1.
#[derive(Debug, Clone, PartialEq)]
pub struct File {
    pub path: String,
    pub bytes: u64,
    pub sha1: String,
}

/// A parsed manifest: the base URL every path is joined to, and the files.
#[derive(Debug, Clone, PartialEq)]
pub struct Manifest {
    pub base: String,
    pub files: Vec<File>,
}

/// Read a manifest: `base<TAB><url>` first, then `<sha1><TAB><bytes><TAB><path>` per file.
pub fn parse_manifest(text: &str) -> Result<Manifest, String> {
    let mut lines = text.lines().filter(|l| !l.trim().is_empty());
    let base = match lines.next().and_then(|l| l.split_once('\t')) {
        Some(("base", url)) if url.starts_with("http") && url.ends_with('/') => url.to_string(),
        _ => return Err("a manifest starts with `base<TAB>https://…/`".into()),
    };
    let mut files = Vec::new();
    for line in lines {
        let mut cols = line.splitn(3, '\t');
        let (Some(sha1), Some(bytes), Some(path)) = (cols.next(), cols.next(), cols.next()) else {
            return Err(format!("a manifest line has three columns: {line}"));
        };
        let bytes = bytes.parse().map_err(|_| format!("not a size: {line}"))?;
        if sha1.len() != 40 || escapes(path) {
            return Err(format!("a bad manifest line: {line}"));
        }
        files.push(File {
            path: path.into(),
            bytes,
            sha1: sha1.into(),
        });
    }
    Ok(Manifest { base, files })
}

/// The catalogue's row for a manifest: its URL is the base, its pin the manifest's SHA-256, its size the sum.
pub fn instrument_of(name: &str, label: &str, manifest: &str) -> Instrument {
    let m = parse_manifest(manifest).unwrap_or_else(|e| panic!("the manifest of {name}: {e}"));
    Instrument {
        name: name.into(),
        label: label.into(),
        url: m.base,
        sha256: sha256_of_bytes(manifest.as_bytes()),
        bytes: m.files.iter().map(|f| f.bytes).sum(),
        files: m.files,
    }
}

/// The SHA-1 git gives a blob of this file's content, empty when it cannot be read.
pub fn git_blob_sha1(file: &Path) -> String {
    let Ok(body) = std::fs::read(file) else {
        return String::new();
    };
    let mut hash = Sha1::new();
    hash.update(format!("blob {}\0", body.len()).as_bytes());
    hash.update(&body);
    hash.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// `path` joined to `base`, each segment percent-encoded: a VSCO sample is named `A#1.wav`.
pub fn file_url(base: &str, path: &str) -> Result<String, String> {
    let mut url = Url::parse(base).map_err(|e| format!("{base}: {e}"))?;
    url.path_segments_mut()
        .map_err(|()| format!("{base} cannot take a path"))?
        .pop_if_empty()
        .extend(path.split('/'));
    Ok(url.into())
}

/// Fetch every file of `i` into `<name>.files`, each verified, then move it into place and write the marker.
pub async fn install(
    root: &Path,
    i: &Instrument,
    timeout: Duration,
    mut report: impl FnMut(Progress) + Send,
) -> Result<(), String> {
    let stage = root.join(format!("{}.files", i.name));
    std::fs::create_dir_all(&stage)
        .map_err(|e| format!("cannot create {}: {e}", stage.display()))?;
    let (total, tls) = (i.bytes, crate::trust::client_config());
    let mut done = 0u64;
    for f in &i.files {
        let at = stage.join(&f.path);
        // Renamed here only once verified: landed by an earlier try.
        if at.is_file() {
            done += f.bytes;
            continue;
        }
        if let Some(parent) = at.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let part = at.with_file_name(format!(
            "{}.part",
            at.file_name().unwrap_or_default().to_string_lossy()
        ));
        let url = file_url(&i.url, &f.path)?;
        let before = done;
        crate::download::fetch(tls.clone(), &url, &part, timeout, |got| {
            report(Progress {
                received: (before + got.min(f.bytes)).min(total),
                total,
                phase: Phase::Downloading,
            });
        })
        .await?;
        let held = part.clone();
        let sha1 = tokio::task::spawn_blocking(move || git_blob_sha1(&held))
            .await
            .map_err(|e| e.to_string())?;
        if sha1 != f.sha1 {
            let _ = std::fs::remove_file(&part);
            return Err(format!(
                "{} does not match its pin (git sha1 {sha1}), refused",
                f.path
            ));
        }
        std::fs::rename(&part, &at).map_err(|e| e.to_string())?;
        done += f.bytes;
    }
    report(Progress {
        received: total,
        total,
        phase: Phase::Unpacking,
    });
    let (folder, pin) = (root.join(&i.name), i.sha256.clone());
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::rename(&stage, &folder)
            .map_err(|e| format!("could not move the instrument into place: {e}"))?;
        std::fs::write(folder.join(MARKER), format!("{pin}\n")).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
