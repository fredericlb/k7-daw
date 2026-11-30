// radial/mod.rs — a right-click as a ring of eight: the curated slots of `radials.json` filled with the rows the context offers.
// A reader would get wrong that the file decides what a slot does: it names a verb, and the row (its line, its confirm) is the menu's own.

mod def;
mod fixed;

use super::menu::{Item, MenuCtx, Text, context_menu};
use crate::palette::CommandInfo;
use def::{ChildDef, CommandDef, FIXED_AT, SLOTS};
use serde::Serialize;

pub use def::{Fixed, Menus, SlotDef, parse, problems};
pub use fixed::Action;

/// A command slot: the matched row, its icon, and the curated words when the file gives some.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Cmd {
    pub item: Item,
    pub icon: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub label: Option<Text>,
}

/// A second-level slot.
// Built once per click and serialized at once: a box would only be unwrapped again.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Leaf {
    Empty,
    Command(Cmd),
}

/// A first-level slot. A fixed entry says whether it works here and what picking it does: a line, a row, or a shell action.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Slot {
    Empty,
    Command(Cmd),
    Group {
        icon: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        label: Option<Text>,
        children: Vec<Leaf>,
    },
    Fixed {
        id: Fixed,
        enabled: bool,
        /// Delete: the entity's own row.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        item: Option<Item>,
        /// Prompt: what the command bar is pre-written with, never complete.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        line: Option<String>,
        /// Copy and paste: the shell acts on the selection and the caret, which no command line carries.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        action: Option<Action>,
    },
}

/// The ring for one right-click: always eight slots, clockwise from the top.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Radial {
    pub slots: Vec<Slot>,
}

/// The key of a context in `radials.json`; a chain and a sink have none.
#[must_use]
pub fn key_of(ctx: &MenuCtx) -> Option<&'static str> {
    Some(match ctx {
        MenuCtx::Track { .. } => "track",
        MenuCtx::TrackLane { .. } => "track-lane",
        MenuCtx::Group { .. } => "group",
        MenuCtx::Module { .. } => "module",
        MenuCtx::Clip { .. } => "clip",
        MenuCtx::Param { .. } => "param",
        MenuCtx::CurvePoint { .. } => "curve-point",
        MenuCtx::CurveCard { .. } => "curve-card",
        MenuCtx::Assembly { .. } => "assembly",
        MenuCtx::MarkerAdd { .. } => "marker-add",
        MenuCtx::Marker { .. } => "marker",
        MenuCtx::Timeline { .. } => "timeline",
        MenuCtx::WarpPoint { .. } => "warp-point",
        MenuCtx::PictureShot { .. } => "picture-shot",
        MenuCtx::PictureLane { .. } => "picture-lane",
        MenuCtx::Tap { .. } => "tap",
        MenuCtx::Note { .. } => "note",
        MenuCtx::Chain { .. } | MenuCtx::Sink { .. } => return None,
    })
}

/// Rows already given to a slot: a verb that appears twice (a rack's two inserts) gives its second row to its second slot.
struct Rows<'a> {
    items: &'a [Item],
    used: Vec<bool>,
}

impl Rows<'_> {
    fn take(&mut self, def: &CommandDef) -> Option<Item> {
        let named = |i: &Item| i.label.key.is_some();
        let at = self.items.iter().enumerate().position(|(n, i)| {
            !self.used[n]
                && i.verb == def.verb
                && match &def.name {
                    Some(name) => i.label.key.as_deref() == Some(name),
                    None => !named(i),
                }
        });
        // A slot with no name falls back to a hand-named row of its verb, such as the several-lanes group.
        let at = at.or_else(|| {
            if def.name.is_some() {
                return None;
            }
            self.items
                .iter()
                .enumerate()
                .position(|(n, i)| !self.used[n] && i.verb == def.verb)
        })?;
        self.used[at] = true;
        Some(self.items[at].clone())
    }

    fn cmd(&mut self, def: &CommandDef) -> Option<Cmd> {
        Some(Cmd {
            item: self.take(def)?,
            icon: def.icon.clone(),
            label: def.label.as_deref().map(Text::plain),
        })
    }
}

fn leaf(rows: &mut Rows, def: &Option<ChildDef>) -> Leaf {
    match def {
        Some(ChildDef::Command(c)) => rows.cmd(c).map_or(Leaf::Empty, Leaf::Command),
        None => Leaf::Empty,
    }
}

fn slot(rows: &mut Rows, def: &Option<SlotDef>) -> Slot {
    match def {
        Some(SlotDef::Command(c)) => rows.cmd(c).map_or(Slot::Empty, Slot::Command),
        Some(SlotDef::Group { icon, label, children }) => {
            let children: Vec<Leaf> = children.iter().map(|c| leaf(rows, c)).collect();
            if children.iter().all(|c| matches!(c, Leaf::Empty)) {
                return Slot::Empty;
            }
            Slot::Group {
                icon: icon.clone(),
                label: label.as_deref().map(Text::plain),
                children,
            }
        }
        // The file repeats where the fixed four stand; the rule below places them.
        Some(SlotDef::Fixed { .. }) | None => Slot::Empty,
    }
}

/// The ring for a context: the curated slots filled from the rows `context_menu` offers, the fixed four at their places.
#[must_use]
pub fn radial_menu(ctx: &MenuCtx, commands: &[CommandInfo], locale: &str) -> Radial {
    let items = context_menu(ctx, commands, locale);
    let mut rows = Rows {
        used: vec![false; items.len()],
        items: &items,
    };
    let empty: Vec<Option<SlotDef>> = Vec::new();
    let defs = key_of(ctx).and_then(|k| def::menus().get(k)).unwrap_or(&empty);
    let mut slots: Vec<Slot> = (0..SLOTS)
        .map(|i| defs.get(i).map_or(Slot::Empty, |d| slot(&mut rows, d)))
        .collect();
    for (id, at) in FIXED_AT {
        slots[at] = fixed::entry(id, ctx, &items);
    }
    Radial { slots }
}
