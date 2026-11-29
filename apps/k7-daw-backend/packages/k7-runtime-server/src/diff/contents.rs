//! contents.rs — the changes inside one track kept in both documents: its clips, its plugins in chain order,
//! its automation lanes; and the settings of one kept plugin, shared with the master chain.
//! What a reader gets wrong: a removed param stays where it was, except the engine's own stage, whose absence
//! means neutral (`docs/mix.md` in k7-runtime).

use super::change::{Change, Kind};
use super::keys::{clip_key, clip_moved, files_moved, index, must_replace, plugin_key};
use super::val::{b, list, s, same_at};
use serde_json::Value;

/// Which taps leave by which pair, and which tracks those pairs feed: the racks behind them are built whole.
pub fn tap_routing_signature(doc: &Value) -> String {
    let mut sig = String::new();
    for t in list(doc, "tracks") {
        for p in list(t, "plugins") {
            for o in list(p, "tapOuts") {
                sig += &format!(
                    "{}:{}>{};",
                    s(p, "id"),
                    o["note"].as_i64().unwrap_or(0),
                    o["pair"].as_i64().unwrap_or(0)
                );
            }
        }
        let from = t.get("inputFrom").unwrap_or(&Value::Null);
        if !s(from, "plugin").is_empty() {
            sig += &format!(
                "{}<{}#{};",
                s(t, "id"),
                s(from, "plugin"),
                from["pair"].as_i64().unwrap_or(0)
            );
        }
    }
    sig
}

/// The engine's own stages, and what their absence from the file means.
const NEUTRAL: [(&str, f64); 3] = [
    ("@mix", 1.0),
    ("@input-volume", 0.0),
    ("@output-volume", 0.0),
];

/// A kept instance's bypass and parameters, as in-place changes; a track's chain and the master's share it.
pub fn plugin_settings(was: &Value, p: &Value, track_id: &str, out: &mut Vec<Change>) {
    // Bypass compared here rather than left to a rebuild, which would cut every reverb tail.
    if b(p, "enabled", true) != b(was, "enabled", true) {
        out.push(Change {
            enabled: b(p, "enabled", true),
            ..Change::plugin(Kind::PluginEnabledChanged, track_id, p)
        });
    }
    let (old, now) = (was.get("params"), p.get("params"));
    let at = |m: Option<&Value>, name: &str| {
        m.and_then(|m| m.get(name))
            .map(|v| v.as_f64().unwrap_or(0.0))
    };
    for (name, value) in now.and_then(Value::as_object).into_iter().flatten() {
        let value = value.as_f64().unwrap_or(0.0);
        if at(old, name) != Some(value) {
            out.push(param(track_id, s(p, "id"), name, value));
        }
    }
    for (name, neutral) in NEUTRAL {
        if at(old, name).is_some() && at(now, name).is_none() {
            out.push(param(track_id, s(p, "id"), name, neutral));
        }
    }
}

fn param(track_id: &str, plugin_id: &str, name: &str, value: f64) -> Change {
    Change {
        plugin_id: plugin_id.to_owned(),
        param_name: name.to_owned(),
        param_value: value,
        ..Change::new(Kind::PluginParamChanged, track_id)
    }
}

/// The contents of one track that exists in both documents.
pub fn track_contents(from: &Value, to: &Value, out: &mut Vec<Change>, warnings: &mut Vec<String>) {
    let id = s(to, "id");
    let (clips_from, clips_to) = (
        index(list(from, "clips"), clip_key, warnings),
        index(list(to, "clips"), clip_key, warnings),
    );
    for (k, c) in &clips_from {
        if !clips_to.contains_key(k) {
            out.push(Change::clip(Kind::ClipRemoved, id, c));
        }
    }
    for (k, c) in &clips_to {
        match clips_from.get(k) {
            None => out.push(Change::clip(Kind::ClipAdded, id, c)),
            Some(was) if clip_moved(was, c) => out.push(Change::clip(Kind::ClipMoved, id, c)),
            Some(_) => {}
        }
    }

    let (plugs_from, plugs_to) = (
        index(list(from, "plugins"), plugin_key, warnings),
        index(list(to, "plugins"), plugin_key, warnings),
    );
    for (k, p) in &plugs_from {
        if plugs_to.get(k).is_none_or(|now| must_replace(p, now)) {
            out.push(Change::plugin(Kind::PluginRemoved, id, p));
        }
    }
    // In CHAIN order, not key order: an add is placed after its predecessor, which must already be in.
    for p in list(to, "plugins") {
        let k = plugin_key(p);
        // A duplicate key is diffed once, as the index keeps it.
        if !plugs_to.get(&k).is_some_and(|own| std::ptr::eq(*own, p)) {
            continue;
        }
        let Some(was) = plugs_from.get(&k) else {
            out.push(Change::plugin(Kind::PluginAdded, id, p));
            continue;
        };
        if must_replace(was, p) {
            out.push(Change::plugin(Kind::PluginAdded, id, p));
            continue;
        }
        // Another preset, model, IR, record or second input, into the SAME instance.
        if files_moved(was, p) {
            out.push(Change::plugin(Kind::PluginReloaded, id, p));
        }
        // A save of the pattern file: the plugin re-evaluates it and plays on, where a replace would restart the lane.
        if s(p, "patternSource") != s(was, "patternSource") {
            out.push(Change::plugin(Kind::PatternChanged, id, p));
        }
        plugin_settings(was, p, id, out);
    }

    // Automation is coarse: a lane is replaced whenever any lane's points change.
    let (lanes_from, lanes_to) = (list(from, "automation"), list(to, "automation"));
    let same_lanes = lanes_from.len() == lanes_to.len()
        && lanes_from.iter().zip(lanes_to).all(|(a, z)| {
            s(a, "param") == s(z, "param")
                && s(a, "pluginId") == s(z, "pluginId")
                && b(a, "bipolar", false) == b(z, "bipolar", false)
                && same_at(a, z, "points")
        });
    if !same_lanes {
        for lane in lanes_to {
            out.push(Change {
                automation: Some(lane.clone()),
                ..Change::new(Kind::AutomationChanged, id)
            });
        }
    }
}
