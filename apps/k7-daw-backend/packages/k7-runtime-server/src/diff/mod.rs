//! diff — the changes that turn one validated document into the next, in the order the engine applies them.
//! The server keeps each session's baseline (the last document the engine applied) and hands `apply` the
//! document AND this list, so the engine reads a diff instead of computing one. `docs/diff.md` holds the rules.
//! What a reader gets wrong: removals come before adds and tracks before their contents, since an add may
//! name a lane that must already exist; the order of the list is part of its meaning.

mod baseline;
mod change;
mod contents;
mod fmt;
mod keys;
mod plan;
mod val;

pub use baseline::{Baselines, empty_doc};
pub use change::{Change, Kind, describe};
pub use plan::{feeds_bus_only, plan_json, plan_sends, routing_signature};

use contents::{plugin_settings, tap_routing_signature, track_contents};
use keys::{index, same_master_run, track_key};
use serde_json::Value;
use std::collections::BTreeSet;
use val::{b, f, i, list, s, same_at};

/// The change list of one apply, and what the diff had to say about the documents.
pub struct Diff {
    pub changes: Vec<Change>,
    /// A key two entries answered to: said by the engine under the session's build.
    pub warnings: Vec<String>,
}

impl Diff {
    /// True when any change cannot be applied in place and the song is built again.
    pub fn needs_full_rebuild(&self) -> bool {
        self.changes.iter().any(Change::forces_rebuild)
    }

    /// The JSON the engine reads: the verdict, the warnings and the changes. A rebuild applies none of them in
    /// place, so their snapshots (the whole of a first song) are left out and only the words go.
    pub fn to_json(&self) -> String {
        self.json(self.needs_full_rebuild())
    }

    /// The same list for a session with no baseline: a song diffed from nothing is built whole, so the verdict is a rebuild.
    pub fn to_json_from_nothing(&self) -> String {
        self.json(true)
    }

    fn json(&self, full: bool) -> String {
        let mut changes = self.changes.clone();
        if full {
            for c in &mut changes {
                (c.track, c.clip, c.plugin, c.automation) = (None, None, None, None);
            }
        }
        let doc =
            serde_json::json!({"fullRebuild": full, "warnings": self.warnings, "changes": changes});
        crate::wire::json::dump(&doc)
    }
}

/// The ordered changes that turn `from` into `to`.
pub fn diff(from: &Value, to: &Value) -> Diff {
    let mut out = Vec::new();
    let mut warnings = Vec::new();

    if i(from, "sampleRate") != i(to, "sampleRate") {
        out.push(Change {
            int_a: i(to, "sampleRate"),
            ..Change::new(Kind::SampleRateChanged, "")
        });
    }
    if f(from, "tempo") != f(to, "tempo") {
        out.push(Change {
            double_value: f(to, "tempo"),
            ..Change::new(Kind::TempoChanged, "")
        });
    }
    // A float compared for exact equality on purpose: it is carried verbatim from the document, never computed.
    if f(from, "masterVolume") != f(to, "masterVolume") {
        out.push(Change {
            double_value: f(to, "masterVolume"),
            ..Change::new(Kind::MasterVolumeChanged, "")
        });
    }
    // Another master run is one change and a rebuild; the same run is set in place, track-less.
    let (master_from, master_to) = (list(from, "masterPlugins"), list(to, "masterPlugins"));
    if !same_master_run(master_from, master_to) {
        out.push(Change::new(Kind::MasterChainChanged, ""));
    } else {
        for (was, now) in master_from.iter().zip(master_to) {
            plugin_settings(was, now, "", &mut out);
        }
    }
    if i(from, "timeSigNumerator") != i(to, "timeSigNumerator")
        || i(from, "timeSigDenominator") != i(to, "timeSigDenominator")
    {
        out.push(Change {
            int_a: i(to, "timeSigNumerator"),
            int_b: i(to, "timeSigDenominator"),
            ..Change::new(Kind::TimeSignatureChanged, "")
        });
    }

    let (tracks_from, tracks_to) = (list(from, "tracks"), list(to, "tracks"));
    let from_tracks = index(tracks_from, track_key, &mut warnings);
    let to_tracks = index(tracks_to, track_key, &mut warnings);

    // Sends are wired for the whole song in one pass, so a routing that moved anywhere is one change.
    if routing_signature(from) != routing_signature(to)
        || tap_routing_signature(from) != tap_routing_signature(to)
    {
        out.push(Change::new(Kind::SendsRewired, ""));
    } else {
        for (k, t) in &to_tracks {
            let Some(was) = from_tracks.get(k) else {
                continue;
            };
            let (sends_was, sends_now) = (list(was, "sends"), list(t, "sends"));
            let moved = sends_was.len() != sends_now.len()
                || sends_was
                    .iter()
                    .zip(sends_now)
                    .any(|(a, z)| f(a, "level") != f(z, "level"));
            if moved {
                out.push(Change::track(Kind::SendLevelChanged, t));
            }
        }
    }

    // The tracks both documents hold, in each one's order: a lane is found by index, so a reorder is a change.
    // An ADDED track is in place only at the END: one inserted before a kept track shifts every lane after it.
    {
        let kept: Vec<&str> = tracks_from
            .iter()
            .filter(|t| to_tracks.contains_key(&track_key(t)))
            .map(|t| s(t, "id"))
            .collect();
        let (mut now, mut added_seen, mut kept_after_added) = (Vec::new(), false, false);
        for t in tracks_to {
            if from_tracks.contains_key(&track_key(t)) {
                now.push(s(t, "id"));
                kept_after_added = kept_after_added || added_seen;
            } else {
                added_seen = true;
            }
        }
        if kept != now || kept_after_added {
            out.push(Change::new(Kind::TracksReordered, ""));
        }
    }

    // Removals first, so indices and contents settle before adds.
    for (k, t) in &from_tracks {
        if !to_tracks.contains_key(k) {
            out.push(Change::track(Kind::TrackRemoved, t));
        }
    }
    for (k, t) in &to_tracks {
        match from_tracks.get(k) {
            None => added_track(t, &mut out, &mut warnings),
            Some(was) => kept_track(was, t, &mut out, &mut warnings),
        }
    }
    sidechain_sources(tracks_from, tracks_to, &from_tracks, &mut out);

    for c in &mut out {
        c.text = describe(c);
    }
    Diff {
        changes: out,
        warnings,
    }
}

/// A track the document gained: its lane, then its contents, then the input and output it arrives with.
fn added_track(t: &Value, out: &mut Vec<Change>, warnings: &mut Vec<String>) {
    out.push(Change::track(Kind::TrackAdded, t));
    track_contents(&serde_json::json!({"id": s(t, "id")}), t, out, warnings);
    // TrackAdded only creates the lane, so an input or a pair it arrives with is hooked up explicitly.
    if !list(t, "inputChannels").is_empty() {
        out.push(Change::track(Kind::TrackInputChanged, t));
    }
    if !list(t, "outputChannels").is_empty() {
        out.push(Change::track(Kind::TrackOutputChanged, t));
    }
}

fn kept_track(was: &Value, t: &Value, out: &mut Vec<Change>, warnings: &mut Vec<String>) {
    if s(was, "name") != s(t, "name") {
        out.push(Change::track(Kind::TrackRenamed, t));
    }
    if b(was, "mute", false) != b(t, "mute", false) || b(was, "solo", false) != b(t, "solo", false)
    {
        out.push(Change::track(Kind::TrackParamsChanged, t));
    }
    if !same_at(was, t, "inputChannels")
        || s(was, "monitor") != s(t, "monitor")
        || f(was, "inputGain") != f(t, "inputGain")
    {
        out.push(Change::track(Kind::TrackInputChanged, t));
    }
    if !same_at(was, t, "outputChannels") {
        out.push(Change::track(Kind::TrackOutputChanged, t));
    }
    track_contents(was, t, out, warnings);
}

/// A second input whose SOURCE track just arrived or went is wired now, though its module did not change.
fn sidechain_sources(
    from: &[Value],
    to: &[Value],
    from_tracks: &std::collections::BTreeMap<String, &Value>,
    out: &mut Vec<Change>,
) {
    let ids = |tracks: &[Value]| -> BTreeSet<String> {
        tracks.iter().map(|t| s(t, "id").to_owned()).collect()
    };
    let (from_ids, to_ids) = (ids(from), ids(to));
    for t in to {
        let Some(was) = from_tracks.get(&track_key(t)) else {
            continue;
        };
        for p in list(t, "plugins") {
            let source = s(p, "sidechainFrom");
            if source.is_empty() || from_ids.contains(source) == to_ids.contains(source) {
                continue;
            }
            for q in list(was, "plugins") {
                if keys::plugin_key(q) == keys::plugin_key(p)
                    && !keys::must_replace(q, p)
                    && !keys::files_moved(q, p)
                {
                    out.push(Change::plugin(Kind::PluginReloaded, s(t, "id"), p));
                }
            }
        }
    }
}
