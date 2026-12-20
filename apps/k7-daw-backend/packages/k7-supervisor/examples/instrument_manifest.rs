//! instrument_manifest — prints the manifest of one family of a repository's SFZ programs, for the catalogue's
//! `src/instruments/manifests/`. Reads what `docs/instruments.md` ("Writing a manifest") says to fetch first: the
//! repository's tree at one commit as `<sha1><TAB><bytes><TAB><path>` lines, and its root `.sfz` files in a folder.
//! Usage: `cargo run --example instrument_manifest -- <tree.tsv> <sfz-folder> <base-url> <family>`.

use k7_supervisor::instruments::{File, sfz};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [tree, folder, base, family] = args.as_slice() else {
        return Err(
            "usage: instrument_manifest <tree.tsv> <sfz-folder> <base-url> <family>".into(),
        );
    };
    let tree: Vec<File> = std::fs::read_to_string(tree)
        .map_err(|e| format!("{tree}: {e}"))?
        .lines()
        .filter_map(|l| {
            let mut c = l.splitn(3, '\t');
            let (sha1, bytes, path) = (c.next()?, c.next()?, c.next()?);
            Some(File {
                path: path.into(),
                bytes: bytes.parse().ok()?,
                sha1: sha1.into(),
            })
        })
        .collect();
    let mut programs = Vec::new();
    for entry in std::fs::read_dir(folder).map_err(|e| format!("{folder}: {e}"))? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.extension().is_some_and(|e| e == "sfz") {
            let name = path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            let bytes = std::fs::read(&path).map_err(|e| format!("{name}: {e}"))?;
            programs.push((name, String::from_utf8_lossy(&bytes).into_owned()));
        }
    }
    programs.sort();
    print!("{}", sfz::family_manifest(&tree, &programs, family, base)?);
    Ok(())
}
