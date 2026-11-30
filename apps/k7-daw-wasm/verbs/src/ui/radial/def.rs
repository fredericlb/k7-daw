// def.rs — the curated radials: `radials.json` parsed once, and the rule that places the four fixed entries.
// A reader would get wrong that the file places the fixed four: it only repeats where they stand, and a test fails when it disagrees.
// The choices behind the ring are in apps/k7-daw-frontend/docs/contextMenu.md.

use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// Slots in a ring, clockwise from the top: N, NE, E, SE, S, SW, W, NW.
pub const SLOTS: usize = 8;

/// The entries every first-level menu carries, each at the place the page learns by heart.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, serde::Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum Fixed {
    Prompt,
    Copy,
    Delete,
    Paste,
}

/// Where each fixed entry stands: delete on top, paste beside it, the prompt on the left and copy above it.
pub const FIXED_AT: [(Fixed, usize); 4] = [
    (Fixed::Delete, 0),
    (Fixed::Paste, 1),
    (Fixed::Prompt, 6),
    (Fixed::Copy, 7),
];

/// A curated command: the verb, and the name of the hand-named row when the verb has several.
#[derive(Clone, Debug, Deserialize)]
pub struct CommandDef {
    pub verb: String,
    #[serde(default)]
    pub name: Option<String>,
    pub icon: String,
    #[serde(default)]
    pub label: Option<String>,
}

/// A second-level slot: a command or nothing, never a group.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ChildDef {
    Command(CommandDef),
}

/// A first-level slot as the file writes it.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SlotDef {
    Fixed {
        id: Fixed,
    },
    Command(CommandDef),
    Group {
        icon: String,
        #[serde(default)]
        label: Option<String>,
        children: Vec<Option<ChildDef>>,
    },
}

/// Every menu of the file, by the key of what was clicked.
pub type Menus = BTreeMap<String, Vec<Option<SlotDef>>>;

const SOURCE: &str = include_str!("radials.json");

/// The file as parsed, or why it is not a menu set.
pub fn parse() -> Result<Menus, serde_json::Error> {
    serde_json::from_str(SOURCE)
}

/// The curated menus, parsed once; a file that does not parse leaves every menu with only its fixed four.
pub fn menus() -> &'static Menus {
    static MENUS: OnceLock<Menus> = OnceLock::new();
    MENUS.get_or_init(|| parse().unwrap_or_default())
}

/// What is wrong with a menu's slots: wrong count, a fixed entry off its place, or a group in a group.
#[must_use]
pub fn problems(key: &str, slots: &[Option<SlotDef>]) -> Vec<String> {
    let mut out = Vec::new();
    if slots.len() != SLOTS {
        out.push(format!("{key}: {} slots, not {SLOTS}", slots.len()));
    }
    for (i, slot) in slots.iter().enumerate() {
        let want = FIXED_AT.iter().find(|(_, at)| *at == i).map(|(f, _)| *f);
        match (slot, want) {
            (Some(SlotDef::Fixed { id }), Some(f)) if *id == f => {}
            (_, Some(f)) => out.push(format!("{key}: slot {i} must be fixed {f:?}")),
            (Some(SlotDef::Fixed { id }), None) => out.push(format!("{key}: fixed {id:?} off its place at {i}")),
            (Some(SlotDef::Group { children, .. }), None) if children.len() != SLOTS => {
                out.push(format!(
                    "{key}: group at {i} has {} children, not {SLOTS}",
                    children.len()
                ));
            }
            _ => {}
        }
    }
    out
}
