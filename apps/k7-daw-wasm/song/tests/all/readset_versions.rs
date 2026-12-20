// readset_versions.rs — a re-check trusts what lies inside a published library version, and only that.
// A reader would get wrong what still counts: the version's manifest is stat'ed, so a version taken away is a change.

use crate::support::Tmp;
use song::{DiskSource, Source, Watch};
use std::fs;

/// The read set of a stat of each of `rels`, over a disk source mounting the whole folder.
fn checked(t: &Tmp, rels: &[&str]) -> (DiskSource, song::ReadSet) {
    let src = DiskSource::new(&[t.at("")]).expect("source");
    let watch = Watch::new(&src);
    for r in rels {
        watch.stat(&t.at(r)).expect("stat");
    }
    let set = watch.into_set();
    (src, set)
}

#[test]
fn a_file_inside_a_published_version_is_trusted_and_its_manifest_is_not() {
    let t = Tmp::new("ver");
    t.write("libraries/core/17/library.k7x", "version(17)\n");
    t.write("libraries/core/17/modules/eq.k7x", "a\n");
    let (src, set) = checked(&t, &["libraries/core/17/modules/eq.k7x"]);
    t.write("libraries/core/17/modules/eq.k7x", "a longer text\n");
    assert!(
        set.valid(&src),
        "nothing in a version is ever rewritten, so its files are not stat'ed"
    );
    fs::remove_file(t.0.join("libraries/core/17/library.k7x")).expect("remove");
    assert!(!set.valid(&src), "a version taken away is a change");
}

#[test]
fn a_draft_a_folder_named_by_a_number_without_a_manifest_and_a_memory_source_are_checked() {
    let t = Tmp::new("ver-draft");
    t.write("libraries/core/draft/modules/eq.k7x", "a\n");
    t.write("song/808/kick.k7x", "a\n");
    let (src, set) = checked(&t, &["libraries/core/draft/modules/eq.k7x", "song/808/kick.k7x"]);
    t.write("song/808/kick.k7x", "a longer text\n");
    assert!(!set.valid(&src), "a number-named folder with no manifest is no version");
    let mem = crate::support::mem(&[("libraries/core/17/library.k7x", "version(17)\n")]);
    assert!(!mem.fixed_versions(), "a memory source promises nothing");
}
