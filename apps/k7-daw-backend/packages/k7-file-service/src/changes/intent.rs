//! intent.rs — the landing's manifest, written and synced before its first rename, so a crash or a power cut in the
//! middle of a set is undone at the next landing in that folder or the next open of the project: every step's
//! target, the backup that keeps its old content, the staged new one, a move's source and the folders it made.
//! What a reader gets wrong: `done` is written once every rename landed, so a replay after it only sweeps the backups.

use std::io;

use serde::{Deserialize, Serialize};

use crate::atomic::{is_temp, temp_for, write_atomic};
use crate::paths::{basename, dirname, is_within, join};

/// The base of a manifest's hidden name, `.k7-landing.<pid>.<hex>.tmp`, which every listing already skips.
const BASE: &str = "k7-landing";

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Entry {
    pub target: String,
    /// Where the old content is kept while the set lands; none when the target is new.
    pub backup: Option<String>,
    pub staged: Option<String>,
    pub source: Option<String>,
    pub consumed: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Manifest {
    pub entries: Vec<Entry>,
    /// The folders the set made, outermost first.
    pub made: Vec<String>,
    pub done: bool,
}

/// A manifest on the disk, for the landing that wrote it.
pub struct Intent {
    path: String,
    manifest: Manifest,
}

fn exists(p: &str) -> bool {
    std::fs::symlink_metadata(p).is_ok()
}

/// The deepest folder above every path that the set did not make itself.
fn home_of(paths: &[&str], made: &[String]) -> String {
    let mut dir = paths
        .first()
        .map_or_else(|| ".".to_string(), |p| dirname(p));
    for p in paths {
        while !is_within(&dir, p) && dirname(&dir) != dir {
            dir = dirname(&dir);
        }
    }
    while made.contains(&dir) && dirname(&dir) != dir {
        dir = dirname(&dir);
    }
    dir
}

impl Intent {
    /// Write `manifest` durably in the folder above everything it names, after replaying any a crash left there.
    pub fn write(manifest: Manifest) -> io::Result<Intent> {
        let paths: Vec<&str> = manifest
            .entries
            .iter()
            .flat_map(|e| [Some(&e.target), e.source.as_ref()])
            .flatten()
            .map(String::as_str)
            .collect();
        let dir = home_of(&paths, &manifest.made);
        recover(&dir);
        let intent = Intent {
            path: temp_for(&join(&[&dir, BASE])),
            manifest,
        };
        intent.save()?;
        sync_dir(&dir);
        Ok(intent)
    }

    fn save(&self) -> io::Result<()> {
        let text = serde_json::to_string(&self.manifest).map_err(io::Error::other)?;
        write_atomic(&self.path, text.as_bytes())
    }

    /// Every rename landed: the renames' folders synced, then the manifest says so before a backup goes.
    pub fn done(&mut self) -> io::Result<()> {
        let mut dirs: Vec<String> = Vec::new();
        for e in &self.manifest.entries {
            for p in [Some(&e.target), e.source.as_ref()].into_iter().flatten() {
                let d = dirname(p);
                if !dirs.contains(&d) {
                    dirs.push(d);
                }
            }
        }
        for d in &dirs {
            sync_dir(d);
        }
        self.manifest.done = true;
        self.save()
    }

    /// The landing is over, either way.
    pub fn remove(self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Two names of one file: a rename between them does nothing, so the backup is the one to remove.
pub fn same_file(a: &str, b: &str) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        match (std::fs::symlink_metadata(a), std::fs::symlink_metadata(b)) {
            (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
            _ => false,
        }
    }
    #[cfg(not(unix))]
    {
        let _ = (a, b);
        false
    }
}

/// A folder's own entries made durable, where the OS has such a sync.
fn sync_dir(dir: &str) {
    #[cfg(unix)]
    if let Ok(d) = std::fs::File::open(dir) {
        let _ = d.sync_all();
    }
    #[cfg(not(unix))]
    let _ = dir;
}

/// Is `name` a landing's manifest, of another process than this one unless `ours` too.
fn left_by_crash(name: &str, ours: bool) -> bool {
    if !is_manifest(name) {
        return false;
    }
    // `.k7-landing.<pid>.<hex>.tmp`, read from the right.
    let pid = name.rsplit('.').nth(2).unwrap_or("");
    ours || pid != std::process::id().to_string()
}

/// Replay every manifest a crashed landing left in `dir`: undo a set cut short, sweep one that landed.
pub fn recover(dir: &str) {
    recover_in(dir, false);
}

/// Tests only: `recover` as a new process would, this process's own manifests included.
#[doc(hidden)]
pub fn recover_as_restarted(dir: &str) {
    recover_in(dir, true);
}

fn recover_in(dir: &str, ours: bool) {
    let Ok(read) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if left_by_crash(&name, ours) {
            replay(&join(&[dir, &name]));
        }
    }
}

/// `recover` in `dir` and every folder below it, links not followed: what an open does for its project.
pub fn recover_under(dir: &str) {
    recover(dir);
    let Ok(read) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in read.flatten() {
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            recover_under(&join(&[dir, &entry.file_name().to_string_lossy()]));
        }
    }
}

fn replay(path: &str) {
    let manifest = match std::fs::read_to_string(path).map(|t| serde_json::from_str::<Manifest>(&t))
    {
        Ok(Ok(m)) => m,
        // A manifest cut short was never complete, so no rename followed it.
        Ok(Err(_)) => {
            let _ = std::fs::remove_file(path);
            return;
        }
        Err(_) => return,
    };
    if manifest.done {
        sweep(&manifest);
    } else {
        undo(&manifest);
    }
    let _ = std::fs::remove_file(path);
    eprintln!(
        "[files] replayed the landing a crash cut short in {}: {}",
        dirname(path),
        if manifest.done { "kept" } else { "undone" }
    );
}

fn sweep(m: &Manifest) {
    for e in &m.entries {
        for p in [&e.backup, &e.staged, &e.consumed].into_iter().flatten() {
            let _ = std::fs::remove_file(p);
        }
    }
}

/// Each step undone in reverse: a move put back, the old content restored, a new file taken away.
fn undo(m: &Manifest) {
    for e in m.entries.iter().rev() {
        if let Some(from) = &e.source
            && !exists(from)
            && exists(&e.target)
        {
            let _ = std::fs::rename(&e.target, from);
        }
        match &e.backup {
            Some(b) if exists(b) => {
                if same_file(b, &e.target) {
                    let _ = std::fs::remove_file(b);
                } else {
                    let _ = std::fs::rename(b, &e.target);
                }
            }
            Some(_) => {}
            None => {
                let staged_gone = e.staged.as_ref().is_some_and(|s| !exists(s));
                if staged_gone && exists(&e.target) {
                    let _ = std::fs::remove_file(&e.target);
                }
            }
        }
        if let Some(s) = &e.staged {
            let _ = std::fs::remove_file(s);
        }
    }
    for d in m.made.iter().rev() {
        let _ = std::fs::remove_dir(d);
    }
}

/// Is `name` a landing's manifest.
pub fn is_manifest(name: &str) -> bool {
    is_temp(name) && basename(name).starts_with(&format!(".{BASE}."))
}
