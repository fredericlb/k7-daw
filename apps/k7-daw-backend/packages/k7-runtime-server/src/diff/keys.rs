//! keys.rs — what makes two entries of a song the same one: identity keys, and the three questions asked of a
//! pair that shares a key (replace it, load files into it, move a clip). `docs/diff.md` holds the rules.
//! What a reader gets wrong: a file a module LOADS is not identity; it is `files_moved`, so its tails survive.

use super::fmt::g6;
use super::val::{b, f, list, s, same_at};
use serde_json::Value;
use std::collections::BTreeMap;
use std::collections::btree_map::Entry;

pub fn track_key(t: &Value) -> String {
    format!("track:{}", s(t, "id"))
}

/// An id when the file has one, else the source and start: moving an id-less clip reads as remove and add.
pub fn clip_key(c: &Value) -> String {
    match s(c, "id") {
        "" => format!("clip:{}@{}", s(c, "source"), g6(f(c, "start"))),
        id => format!("clip:{id}"),
    }
}

/// A long text as its length and a 64-bit FNV-1a hash: the key is rebuilt for every plugin on every apply.
fn digest(text: &str) -> String {
    let mut h: u64 = 1469598103934665603;
    for byte in text.bytes() {
        h ^= u64::from(byte);
        h = h.wrapping_mul(1099511628211);
    }
    format!("{}.{h:x}", text.len())
}

/// Type and name as well as the id: one VST3 swapped for another is a replace.
pub fn plugin_key(p: &Value) -> String {
    let id = s(p, "id");
    let base = if id.is_empty() {
        String::new()
    } else {
        format!("{id}:")
    };
    let mut k = format!("plugin:{base}{}:{}", s(p, "type"), s(p, "name"));
    // A jsdsp graph is built in the plugin's constructor, params and all, so an edit must read as a replace.
    if !s(p, "dspGraph").is_empty() {
        k += &format!("~{}", digest(s(p, "dspGraph")));
    }
    // How a pattern picks and plays its events is fixed at construction; its source is not.
    if !s(p, "patternLabel").is_empty() {
        k += &format!(
            "%{}{}/{}{}",
            s(p, "patternLabel"),
            if b(p, "patternCatchAll", false) {
                "*"
            } else {
                ""
            },
            s(p, "patternPlays"),
            if b(p, "patternOnly", true) { "!" } else { "" }
        );
        for c in list(p, "patternClaimed") {
            k += &format!(",{}", c.as_str().unwrap_or(""));
        }
        for bank in list(p, "patternBanks") {
            k += &format!(";{}", bank.as_str().unwrap_or(""));
        }
    }
    k
}

const FILES: [&str; 6] = [
    "path",
    "namFile",
    "irFile",
    "deckFile",
    "sfzFile",
    "surgePatch",
];

/// A pair that shares a key and must still be created again: its graph differs, or a file it loaded is gone.
pub fn must_replace(a: &Value, z: &Value) -> bool {
    s(a, "dspGraph") != s(z, "dspGraph")
        || FILES
            .iter()
            .any(|k| !s(a, k).is_empty() && s(z, k).is_empty())
}

/// A pair whose files or second input moved: loaded again into the same instance, its tails and its place kept.
pub fn files_moved(a: &Value, z: &Value) -> bool {
    FILES.iter().any(|k| s(a, k) != s(z, k))
        || s(a, "sidechainFrom") != s(z, "sidechainFrom")
        || !same_at(a, z, "rack")
}

/// Every field a clip applies at insert time and nowhere else, so one missing is an edit you cannot hear.
pub fn clip_moved(a: &Value, z: &Value) -> bool {
    const NUMBERS: [&str; 10] = [
        "start",
        "length",
        "offset",
        "sourceFrom",
        "sourceTo",
        "loopStart",
        "loopEnd",
        "fadeIn",
        "fadeOut",
        "gainDb",
    ];
    let (xa, xz) = (
        a.get("crossfade").unwrap_or(&Value::Null),
        z.get("crossfade").unwrap_or(&Value::Null),
    );
    let (wa, wz) = (
        a.get("warp").unwrap_or(&Value::Null),
        z.get("warp").unwrap_or(&Value::Null),
    );
    s(a, "source") != s(z, "source")
        || NUMBERS.iter().any(|k| f(a, k) != f(z, k))
        || b(xa, "in", false) != b(xz, "in", false)
        || b(xa, "out", false) != b(xz, "out", false)
        || s(wa, "algorithm") != s(wz, "algorithm")
        || !same_at(wa, wz, "markers")
        || !same_at(a, z, "notes")
        || b(a, "disabled", false) != b(z, "disabled", false)
}

/// Keyed first-wins; a key two entries answer to is named, so an edit to the second is not silently unheard.
pub fn index<'a>(
    items: &'a [Value],
    key: impl Fn(&Value) -> String,
    warnings: &mut Vec<String>,
) -> BTreeMap<String, &'a Value> {
    let mut map = BTreeMap::new();
    for item in items {
        match map.entry(key(item)) {
            Entry::Vacant(slot) => {
                slot.insert(item);
            }
            Entry::Occupied(taken) => warnings.push(format!(
                "two entries share the id '{}' — only the first is diffed, so edits to the other will not be heard",
                taken.key()
            )),
        }
    }
    map
}

/// The master run: the same instances in the same order; bypass and params are left to the in-place path.
pub fn same_master_run(a: &[Value], z: &[Value]) -> bool {
    a.len() == z.len()
        && a.iter().zip(z).all(|(p, q)| {
            plugin_key(p) == plugin_key(q)
                && !must_replace(p, q)
                && !files_moved(p, q)
                && s(p, "patternSource") == s(q, "patternSource")
        })
}
