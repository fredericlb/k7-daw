// scaffold_strips.rs — the channel strips per instrument family: what a new project's lanes carry, and `track strip` loading one.
// A reader would get wrong where the scaffold's strips come from: the same modules as k7-core's strip files, pinned equal below.

mod support;

use k7x::edit::Value;
use song::doc::ProjectDoc;
use song_edit::chain_data::{Chain, Step};
use support::Project;

const STRIP_MODULES: [&str; 5] = [
    "modules/instruments/synth/surge-xt",
    "modules/audio/eq",
    "modules/audio/compressor",
    "modules/audio/channel-saturator",
    "modules/audio/reverb",
];

fn types(d: &ProjectDoc, lane: &str) -> Vec<String> {
    let t = d
        .tracks
        .iter()
        .find(|t| t.id == lane)
        .unwrap_or_else(|| panic!("no lane {lane}"));
    t.plugins.iter().map(|p| p.plugin_type.clone()).collect()
}

fn param(d: &ProjectDoc, lane: &str, kind: &str, name: &str) -> f64 {
    let t = d.tracks.iter().find(|t| t.id == lane).expect("a lane");
    let p = t
        .plugins
        .iter()
        .find(|p| p.plugin_type == kind)
        .unwrap_or_else(|| panic!("{lane}: no {kind}"));
    p.params[name]
}

/// A chain's audio module items, each without its id, in the order they run.
fn modules_of(text: &str) -> Vec<Value> {
    let c = Chain::from_value(&k7x::edit::parse(text).expect("a chain"));
    c.steps
        .iter()
        .flat_map(Step::items)
        .filter(|i| {
            i.get("extends")
                .is_some_and(|e| matches!(e, Value::Str(s) if s.starts_with("@k7-core/audio/")))
        })
        .map(|i| match i {
            Value::Map(m) => Value::Map(m.iter().filter(|(k, _)| k != "id").cloned().collect()),
            other => other.clone(),
        })
        .collect()
}

fn library_strip(family: &str) -> String {
    let at = support::repo().join(format!("k7-core/chains/strips/{family}.k7x"));
    std::fs::read_to_string(at).expect("a strip file")
}

#[test]
fn a_new_project_s_lanes_carry_their_family_s_strip_from_the_library() {
    let p = Project::scaffolded("song");
    for (lane, family) in [("melody", "lead"), ("pad", "pad"), ("kit", "drums")] {
        let own = modules_of(&p.text(&format!("chains/{lane}.k7x")));
        assert_eq!(own, modules_of(&library_strip(family)), "{lane} carries {family}");
    }
}

#[test]
fn the_strips_play_after_the_instrument_with_their_settings() {
    let mut p = Project::scaffolded("song").with_core_parts(&STRIP_MODULES);
    let d = p.doc();
    let melody = types(&d, "melody");
    let comp = melody.iter().position(|t| t == "Compressor").expect("a compressor");
    let chan = melody.iter().position(|t| t == "Channel 7").expect("a channel");
    assert!(comp < chan, "{melody:?}: the compressor drives the channel");
    assert_eq!(param(&d, "melody", "Compressor", "Ratio"), 0.667);
    assert_eq!(param(&d, "pad", "Compressor", "Release"), 300.0);
    assert_eq!(param(&d, "kit", "Channel 7", "Console Type"), 0.5);
}

#[test]
fn a_new_project_s_synth_lanes_play_surge_xt_on_a_patch_of_their_family() {
    let mut p = Project::scaffolded("song").with_core_parts(&STRIP_MODULES);
    let d = p.doc();
    for (lane, patch) in [
        ("melody", "/base/Leads/Classic Lead 1.fxp"),
        ("pad", "/base/Pads/MKS-70 Warm Pad.fxp"),
    ] {
        let t = d.tracks.iter().find(|t| t.id == lane).expect("a lane");
        let synth = t
            .plugins
            .iter()
            .find(|p| p.plugin_type == "Surge XT")
            .expect("Surge XT");
        let at = synth.surge_patch.as_deref().unwrap_or_default();
        assert!(at.ends_with(patch), "{lane}: {at}");
    }
}

#[test]
fn track_strip_copies_a_strip_before_the_lane_s_sends_under_fresh_ids() {
    let mut p = Project::scaffolded("song").with_core_parts(&["chains", "modules/audio"]);
    let before = modules_of(&p.text("chains/pad.k7x")).len();
    p.ok("track strip pad @k7-core/strips/vocals");
    let text = p.text("chains/pad.k7x");
    let after = modules_of(&text);
    assert_eq!(after.len(), before + 2);
    assert_eq!(after[before..], modules_of(&library_strip("vocals"))[..]);
    let lib = library_strip("vocals");
    for line in text.lines().filter(|l| l.contains("id(\"")) {
        let id = line.split('"').nth(1).expect("an id");
        assert!(!lib.contains(id), "{id}: the library's id was kept");
    }
    let c = Chain::from_value(&k7x::edit::parse(&text).expect("a chain"));
    assert!(matches!(c.steps.last(), Some(Step::End(_))), "the sends stay last");
    p.ok("track strip kit bass");
    assert_eq!(
        modules_of(&p.text("chains/kit.k7x")).len(),
        3 + 3,
        "a bare family name is a strip"
    );
}

#[test]
fn track_strip_refuses_an_unknown_strip_and_names_the_others() {
    let mut p = Project::scaffolded("song").with_core_parts(&["chains"]);
    p.refused("track strip pad nothing", "@k7-core/strips/bass");
    p.refused("track strip ghost bass", "no track \"ghost\"");
}

#[test]
fn track_strip_on_a_lane_with_no_sends_keeps_the_strip_on_the_lane() {
    let mut p = Project::scaffolded("song")
        .with_core_parts(&STRIP_MODULES)
        .with_core_parts(&["chains"]);
    let f = format!("{}/chains/melody.k7x", p.dir);
    let bare = "start(true)\nsteps([id(\"id-2\").track(\"melody\"), id(\"id-6\").extends(\"@k7-core/instruments/synth/surge-xt\")])\n";
    song_edit::Fs::write_atomic(&mut p.fs, &f, bare.as_bytes()).expect("a write");
    p.ok("track strip melody lead");
    let d = p.doc();
    assert_eq!(types(&d, "melody").len(), 1 + 3, "{:?}", types(&d, "melody"));
    let lanes = ["kit", "pad", "melody", "id-8", "id-9"];
    assert!(
        d.tracks.iter().all(|t| lanes.contains(&t.id.as_str())),
        "no module split off onto a track of its own"
    );
}
