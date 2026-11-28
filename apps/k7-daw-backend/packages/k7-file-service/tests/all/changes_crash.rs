//! A landing cut short by a crash (the process gone at its Nth rename) is undone from its manifest at the next
//! open, whatever rename it died at; a replaced file is never missing, even mid-landing.

use crate::support;

use std::io;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicUsize, Ordering};

use k7_file_service::atomic::{Fs, Real};
use k7_file_service::changes::commit::commit;
use k7_file_service::changes::intent::{is_manifest, recover, recover_as_restarted};
use serde_json::json;
use support::changes::{planned, seed, text, tree};
use support::entries::Fx;

/// The real disk until the Nth rename, where the process "dies": nothing after it runs, rollback included.
pub struct Crash {
    pub renames: AtomicUsize,
    pub at: usize,
}

impl Fs for Crash {
    fn write_temp(&self, tmp: &str, data: &mut dyn io::Read, mode: Option<u32>) -> io::Result<()> {
        Real.write_temp(tmp, data, mode)
    }
    fn rename(&self, from: &str, to: &str) -> io::Result<()> {
        if self.renames.fetch_add(1, Ordering::SeqCst) == self.at {
            panic!("crash");
        }
        Real.rename(from, to)
    }
    fn remove(&self, path: &str) {
        Real.remove(path)
    }
    fn mode_of(&self, path: &str) -> Option<u32> {
        Real.mode_of(path)
    }
}

fn ops() -> serde_json::Value {
    json!([
        text("song.k7/a.txt", "new a", json!(null)),
        text("song.k7/deep/er/b.txt", "new b", json!(null)),
        { "kind": "remove", "file": "song.k7/gone.txt", "was": null },
        { "kind": "copy", "from": "song.k7/c.txt", "file": "song.k7/c2.txt" },
        { "kind": "move", "from": "song.k7/m.txt", "file": "song.k7/moved/m.txt" },
        { "kind": "move", "from": "song.k7/r.txt", "file": "song.k7/a2.txt", "replace": true },
    ])
}

#[test]
fn a_landing_cut_short_at_any_rename_is_undone_at_the_next_open() {
    let mut n = 0;
    loop {
        let fx = Fx::new(&format!("c-crash-{n}"));
        seed(&fx);
        fx.s.file("studio/workspace/songs/song.k7/a2.txt", "old a2");
        fx.s.file("studio/workspace/songs/song.k7/r.txt", "r");
        let before = tree(&fx.root);
        let p = planned(&fx, ops()).unwrap();
        let fs = Crash {
            renames: AtomicUsize::new(0),
            at: n,
        };
        let crashed = catch_unwind(AssertUnwindSafe(|| commit(&fs, &p, &mut |_| {}))).is_err();
        if !crashed {
            assert!(n >= 4, "the set made {n} renames");
            let after = tree(&fx.root);
            assert_eq!(after.get("song.k7/a2.txt"), Some(&"r".to_string()));
            assert!(!after.keys().any(|k| k.contains(".tmp")), "{after:?}");
            return;
        }
        // Mid-landing, a file the set replaces is still there, old or new.
        let mid = tree(&fx.root);
        assert!(
            mid.contains_key("song.k7/a.txt"),
            "a.txt missing after a crash at rename {n}"
        );
        // This process's own manifest is a landing in flight to `recover`: left as it is.
        recover(&format!("{}/song.k7", fx.root));
        assert_eq!(tree(&fx.root), mid, "a live landing was replayed");
        recover_as_restarted(&format!("{}/song.k7", fx.root));
        let after = tree(&fx.root);
        assert_eq!(after, before, "after a crash at rename {n}");
        assert!(
            !after
                .keys()
                .any(|k| is_manifest(k.rsplit('/').next().unwrap_or(k)))
        );
        n += 1;
    }
}
