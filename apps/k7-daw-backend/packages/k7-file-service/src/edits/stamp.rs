//! stamp.rs — the format stamp: `format(N)` raised in project.k7x once a lane places an event in seconds (O2) or a sequence has a feel.
//! What a reader gets wrong: best-effort, as the TypeScript is: a file that will not read stamps nothing and is the compile's to report.

use song_edit::format_level::{FEEL_LEVEL, SECONDS_START_LEVEL};
use song_edit::format_stamp::{
    holds_feel, holds_seconds_starts, stamp_format_for_feel, stamp_format_for_seconds,
    stamp_format_level,
};
use song_edit::workspace_doc::ws_data;

use super::DiskFs;
use crate::filter::project_app;
use crate::paths::{basename, dirname};

/// The project folder holding `abs`, walking up to `root`; None when no folder on the way is a project.
fn project_of(root: &str, abs: &str) -> Option<String> {
    let mut dir = dirname(abs);
    while project_app(&basename(&dir)).is_none() {
        if dir == root || dirname(&dir) == dir {
            return None;
        }
        dir = dirname(&dir);
    }
    Some(dir)
}

/// A written `.k7x` placing an event in seconds, or a sequence with a feel, raises its project's level; true when it wrote.
#[must_use]
pub fn stamp_format_for(root: &str, abs: &str) -> bool {
    if !abs.ends_with(".k7x") {
        return false;
    }
    let Some(dir) = project_of(root, abs) else {
        return false;
    };
    let Ok(mut fs) = DiskFs::new(&[dir.as_str()]) else {
        return false;
    };
    let Ok(data) = ws_data(&fs, abs) else {
        return false;
    };
    let level = if holds_feel(&data) && basename(&dirname(abs)) == "sequences" {
        FEEL_LEVEL
    } else if holds_seconds_starts(&data) {
        SECONDS_START_LEVEL
    } else {
        return false;
    };
    stamp_format_level(&mut fs, &dir, level)
}

/// The open's stamp: the level a sequence's feel or a seconds start needs, when `dir` holds one; true when it wrote.
#[must_use]
pub fn stamp_format_at_open(dir: &str) -> bool {
    DiskFs::new(&[dir]).is_ok_and(|mut fs| {
        stamp_format_for_feel(&mut fs, dir) || stamp_format_for_seconds(&mut fs, dir)
    })
}
