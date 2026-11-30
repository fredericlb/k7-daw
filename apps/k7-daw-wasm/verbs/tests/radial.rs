// What a right-click's ring holds: the curated file against the real catalogue, so a renamed verb or a moved fixed entry fails here.
// The fixed four stand where the page learns them; a slot whose row does not apply is empty, never missing.

use serde_json::{Value, json};
use verbs::palette::catalogue;
use verbs::ui::menu::MenuCtx;
use verbs::ui::radial::{Action, Fixed, Leaf, Radial, Slot, parse, problems, radial_menu};

fn ctx(v: Value) -> MenuCtx {
    serde_json::from_value(v).expect("a context")
}

fn ring(v: Value) -> Radial {
    radial_menu(&ctx(v), catalogue(), "en")
}

/// The richest context of each key: every flag that makes a row appear is on.
fn rich() -> Vec<(&'static str, Value)> {
    let sel = json!({ "tracks": "a,b", "from": "1.1", "to": "2.1" });
    vec![
        (
            "track",
            json!({ "kind": "track", "id": "gtr", "picked": ["gtr", "bass"] }),
        ),
        (
            "track-lane",
            json!({ "kind": "track-lane", "id": "gtr", "tc": "2.1", "loop": "set", "sel": sel }),
        ),
        ("group", json!({ "kind": "group", "id": "drums" })),
        (
            "module",
            json!({ "kind": "module", "id": "amp", "native": true, "rack": false }),
        ),
        (
            "clip",
            json!({ "kind": "clip", "id": "riff", "track": "gtr", "tc": "2.1", "sel": sel }),
        ),
        (
            "param",
            json!({ "kind": "param", "id": "amp", "param": "freq", "label": "Freq", "cc": { "ch": 1.0, "cc": 7.0 }, "automated": true }),
        ),
        (
            "curve-point",
            json!({ "kind": "curve-point", "curve": "wob", "param": "freq", "tc": "1.2", "module": "amp" }),
        ),
        (
            "curve-card",
            json!({ "kind": "curve-card", "curve": "wob", "module": "amp", "param": "freq" }),
        ),
        // A free card has no param to automate, so its one row opens the curve itself.
        ("curve-card", json!({ "kind": "curve-card", "curve": "wob" })),
        ("assembly", json!({ "kind": "assembly", "id": "rig", "uses": "rigs/a" })),
        (
            "marker-add",
            json!({ "kind": "marker-add", "tc": "3.1", "loop": "set" }),
        ),
        ("marker", json!({ "kind": "marker", "name": "verse" })),
        ("timeline", json!({ "kind": "timeline", "id": "live" })),
        (
            "warp-point",
            json!({ "kind": "warp-point", "clip": "riff", "src": "1.5" }),
        ),
        (
            "picture-shot",
            json!({ "kind": "picture-shot", "lane": "movie", "at": "12.5", "name": "intro" }),
        ),
        ("picture-lane", json!({ "kind": "picture-lane", "lane": "movie" })),
        ("tap", json!({ "kind": "tap", "id": "kit", "symbol": "kick" })),
        (
            "note",
            json!({ "kind": "note", "sequence": "seq", "note": 60.0, "start": 0.0, "end": 2.0, "at": 1.0,
                    "region": { "lo": 50.0, "hi": 70.0, "from": 0.0, "to": 4.0 } }),
        ),
    ]
}

fn fixed(r: &Radial, id: Fixed) -> &Slot {
    r.slots
        .iter()
        .find(|s| matches!(s, Slot::Fixed { id: i, .. } if *i == id))
        .expect("a fixed entry")
}

fn enabled(r: &Radial, id: Fixed) -> bool {
    matches!(fixed(r, id), Slot::Fixed { enabled: true, .. })
}

#[test]
fn the_file_parses_and_every_menu_holds_eight_slots_with_the_fixed_four_in_place() {
    let menus = parse().expect("radials.json parses");
    let mut bad = Vec::new();
    for (key, slots) in &menus {
        bad.extend(problems(key, slots));
    }
    assert!(bad.is_empty(), "{bad:#?}");
    assert!(menus.len() >= 17);
}

#[test]
fn every_ring_has_eight_slots_and_the_fixed_four_at_their_places() {
    for (key, c) in rich() {
        let r = ring(c);
        assert_eq!(r.slots.len(), 8, "{key}");
        for (id, at) in [
            (Fixed::Delete, 0),
            (Fixed::Paste, 1),
            (Fixed::Prompt, 6),
            (Fixed::Copy, 7),
        ] {
            assert!(
                matches!(&r.slots[at], Slot::Fixed { id: i, .. } if *i == id),
                "{key} at {at}"
            );
        }
    }
}

#[test]
fn a_chain_has_only_the_fixed_four_and_none_but_the_prompt_works() {
    let r = ring(json!({ "kind": "chain", "id": "x" }));
    assert!(enabled(&r, Fixed::Prompt));
    for id in [Fixed::Delete, Fixed::Copy, Fixed::Paste] {
        assert!(!enabled(&r, id));
    }
    assert!(r.slots[2..6].iter().all(|s| matches!(s, Slot::Empty)));
}

/// The file as plain JSON, so a test can read what each slot names without the crate's own types.
fn raw() -> Value {
    serde_json::from_str(include_str!("../src/ui/radial/radials.json")).expect("json")
}

#[test]
fn every_curated_command_finds_a_row_in_some_context_of_its_menu() {
    let raw = raw();
    // A slot is found when any context of its key fills it: a free curve card and a bound one answer different rows.
    let mut found: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    for (key, c) in rich() {
        for (i, s) in ring(c).slots.iter().enumerate() {
            match s {
                Slot::Command(_) => {
                    found.insert(format!("{key}[{i}]"));
                }
                Slot::Group { children, .. } => {
                    for (j, l) in children.iter().enumerate() {
                        if matches!(l, Leaf::Command(_)) {
                            found.insert(format!("{key}[{i}][{j}]"));
                        }
                    }
                }
                _ => {}
            }
        }
    }
    let mut missing = Vec::new();
    for (key, slots) in raw.as_object().expect("menus") {
        for (i, def) in slots.as_array().expect("slots").iter().enumerate() {
            match def["kind"].as_str() {
                Some("command") if !found.contains(&format!("{key}[{i}]")) => {
                    missing.push(format!("{key}[{i}] {}", def["verb"]))
                }
                Some("group") => {
                    for (j, ch) in def["children"].as_array().expect("children").iter().enumerate() {
                        if !ch.is_null() && !found.contains(&format!("{key}[{i}][{j}]")) {
                            missing.push(format!("{key}[{i}][{j}] {}", ch["verb"]));
                        }
                    }
                }
                _ => {}
            }
        }
    }
    assert!(missing.is_empty(), "{missing:#?}");
}

#[test]
fn a_slot_whose_row_does_not_apply_is_empty_and_a_group_of_nothing_goes() {
    // Without a rectangle the note's group holds only rectangle verbs, so no row matches and the group is blank.
    let r = ring(json!({ "kind": "note", "sequence": "seq", "note": 60.0, "start": 0.0, "end": 2.0 }));
    assert_eq!(r.slots[4], Slot::Empty);
    // The note's own removal still fills its slot.
    assert!(matches!(r.slots[2], Slot::Command(_)));
}

#[test]
fn a_loop_row_exists_only_where_a_loop_mode_applies() {
    let with = ring(json!({ "kind": "track-lane", "id": "gtr", "tc": "2.1", "loop": "set" }));
    let without = ring(json!({ "kind": "track-lane", "id": "gtr", "tc": "2.1" }));
    let looped = |r: &Radial| match &r.slots[4] {
        Slot::Group { children, .. } => children
            .iter()
            .any(|c| matches!(c, Leaf::Command(c) if c.item.verb == "transport loop")),
        _ => false,
    };
    assert!(looped(&with));
    assert!(!looped(&without));
}

#[test]
fn delete_is_the_entitys_own_row_or_disabled() {
    for (key, c) in rich() {
        let r = ring(c);
        let on = enabled(&r, Fixed::Delete);
        let wants = matches!(
            key,
            "track"
                | "module"
                | "clip"
                | "assembly"
                | "marker"
                | "curve-point"
                | "picture-shot"
                | "picture-lane"
                | "note"
                | "tap"
                | "warp-point"
        );
        assert_eq!(on, wants, "{key}");
        if let Slot::Fixed { item: Some(i), .. } = fixed(&r, Fixed::Delete) {
            assert!(i.complete || key == "module", "{key}: {}", i.command);
        }
    }
}

#[test]
fn copy_and_paste_work_only_where_k7_can() {
    for (key, c) in rich() {
        let r = ring(c);
        assert_eq!(
            enabled(&r, Fixed::Copy),
            matches!(key, "clip" | "note"),
            "copy on {key}"
        );
        assert_eq!(
            enabled(&r, Fixed::Paste),
            matches!(key, "track-lane" | "clip" | "note"),
            "paste on {key}"
        );
        assert!(matches!(
            fixed(&r, Fixed::Copy),
            Slot::Fixed {
                action: Some(Action::Copy),
                ..
            }
        ));
    }
}

#[test]
fn the_prompt_writes_the_head_of_what_was_clicked_and_is_never_complete() {
    let line = |c: Value| match fixed(&ring(c), Fixed::Prompt) {
        Slot::Fixed { line: Some(l), .. } => l.clone(),
        other => panic!("{other:?}"),
    };
    assert_eq!(line(json!({ "kind": "track", "id": "gtr" })), "track ");
    assert_eq!(
        line(json!({ "kind": "track-lane", "id": "gtr", "tc": "1.1" })),
        "track "
    );
    assert_eq!(line(json!({ "kind": "module", "id": "amp" })), "node ");
    assert_eq!(line(json!({ "kind": "clip", "id": "riff" })), "event ");
    assert_eq!(line(json!({ "kind": "chain", "id": "x" })), "");
}

#[test]
fn a_lane_position_offers_the_ranges_markers_and_empty_sequence_verbs_and_no_placement_verb() {
    let r = ring(json!({ "kind": "track-lane", "id": "gtr", "tc": "2.1" }));
    let verbs: Vec<String> = r
        .slots
        .iter()
        .flat_map(|s| match s {
            Slot::Command(c) => vec![c.item.verb.clone()],
            Slot::Group { children, .. } => children
                .iter()
                .filter_map(|l| {
                    if let Leaf::Command(c) = l {
                        Some(c.item.verb.clone())
                    } else {
                        None
                    }
                })
                .collect(),
            _ => vec![],
        })
        .collect();
    for v in [
        "events move",
        "selection consolidate",
        "sequence empty",
        "project marker new",
        "task mark",
    ] {
        assert!(verbs.iter().any(|x| x == v), "{v} in {verbs:?}");
    }
    assert!(!verbs.iter().any(|x| x == "event remove" || x == "event split"));
}
