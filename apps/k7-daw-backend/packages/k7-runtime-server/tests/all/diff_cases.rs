//! diff_cases.rs — the documents the diff's cases are made of, as pairs of validated documents: the specification
//! `tests/diff.rs` asserts on, and the corpus the C++ engine's shadow is held to (`fixtures/diff_corpus.json`).
//! What a reader gets wrong: a case is a pair read through the parse, so every field is present as the engine
//! would see it; a mutation edits the validated document, whose keys all exist.

use k7_runtime_server::diff::plan_json;
use k7_runtime_server::doc::{Checks, parse_project};
use serde_json::{Value, json};

pub fn parsed(doc: Value) -> Value {
    let checks = Checks::new(|_| true, |_| true, |_, _| {});
    parse_project(&json!({"doc": doc}), "k7", &checks)
        .expect("a readable document")
        .doc
}

pub fn song(tracks: Value) -> Value {
    parsed(json!({"tracks": tracks}))
}

fn track(id: &str, name: &str) -> Value {
    json!({"id": id, "name": name})
}

fn plugin(id: &str, kind: &str, name: &str) -> Value {
    json!({"id": id, "type": kind, "name": name})
}

fn clip(id: &str, start: f64) -> Value {
    json!({"id": id, "type": "audio", "source": "take.wav", "start": start})
}

/// One track holding one plugin, parsed.
fn with_plugin(t: &str, p: Value) -> Value {
    let mut tr = track(t, t);
    tr["plugins"] = json!([p]);
    song(json!([tr]))
}

/// `a` with `edit` applied to its first plugin.
fn edited_plugin(a: &Value, edit: impl FnOnce(&mut Value)) -> Value {
    let mut b = a.clone();
    edit(&mut b["tracks"][0]["plugins"][0]);
    b
}

fn pattern_lane(source: &str, label: &str) -> Value {
    let mut p = plugin("pad:pattern", "studio_pattern", "Pattern");
    p["patternSource"] = json!(source);
    p["patternLabel"] = json!(label);
    with_plugin("pad", p)
}

fn sending(level: f64, muted: bool) -> Value {
    let mut a = track("a", "Vox");
    a["mute"] = json!(muted);
    a["sends"] = json!([{"to": "fx", "level": level, "enabled": true}]);
    song(json!([a, track("fx", "Reverb"), track("b", "Gtr")]))
}

fn taps(pair: i64, fed: bool) -> Value {
    let mut kit = track("kit", "Kit");
    let mut p = plugin("kit:drums", "sampler", "drums");
    if pair > 0 {
        p["tapOuts"] = json!([{"note": 38, "pair": pair}]);
    }
    kit["plugins"] = json!([p]);
    let mut fx = track("snare-fx", "Snare FX");
    if fed {
        fx["inputFrom"] = json!({"plugin": "kit:drums", "pair": pair});
    }
    song(json!([kit, fx]))
}

fn master(plugins: Value) -> Value {
    parsed(json!({"tracks": [track("t1", "Drums")], "masterPlugins": plugins}))
}

fn clip_song() -> Value {
    let mut t = track("t1", "Drums");
    t["clips"] = json!([clip("c1", 0.0)]);
    song(json!([t]))
}

fn tracks(ids: &[&str]) -> Value {
    song(Value::Array(ids.iter().map(|i| track(i, i)).collect()))
}

/// Every case, by name: `(name, from, to)`.
pub fn corpus() -> Vec<(&'static str, Value, Value)> {
    let mut out: Vec<(&'static str, Value, Value)> = Vec::new();
    let mut add = |name: &'static str, a: Value, b: Value| out.push((name, a, b));

    let drums = {
        let mut t = track("t1", "Drums");
        t["plugins"] = json!([plugin("t1:b1", "4osc", "4OSC")]);
        t["clips"] = json!([clip("c1", 0.0)]);
        song(json!([t]))
    };
    add("identical", drums.clone(), drums);

    let a = parsed(json!({}));
    let mut b = a.clone();
    b["tempo"] = json!(140.0);
    add("tempo", a.clone(), b);
    let mut b = a.clone();
    b["sampleRate"] = json!(44100);
    add("sample_rate", a.clone(), b);
    let mut b = a.clone();
    b["timeSigNumerator"] = json!(3);
    add("time_signature", a.clone(), b);
    let mut b = a;
    b["masterVolume"] = json!(-6.0);
    add("master_volume", parsed(json!({})), b);

    add("rename", tracks(&["t1"]), {
        let mut b = tracks(&["t1"]);
        b["tracks"][0]["name"] = json!("Bass");
        b
    });
    let a = tracks(&["t1"]);
    let mut b = a.clone();
    b["tracks"][0]["mute"] = json!(true);
    add("mute", a, b);

    let mut synth = track("t1", "Synth");
    let mut p = plugin("t1:b1", "4osc", "4OSC");
    p["params"] = json!({"cutoff": 0.5});
    synth["plugins"] = json!([p]);
    let a = song(json!([synth]));
    let b = edited_plugin(&a, |p| p["params"]["cutoff"] = json!(0.8));
    add("param_drift", a, b);

    let verb = |params: Value| {
        let mut p = plugin("t1:v", "reverb", "Reverb");
        p["params"] = params;
        with_plugin("t1", p)
    };
    let a = verb(json!({"@mix": 0.3}));
    let b = edited_plugin(&a, |p| {
        p["params"].as_object_mut().unwrap().remove("@mix");
    });
    add("mix_removed", a, b);
    let a = verb(json!({"@input-volume": -6.0, "@output-volume": 3.0}));
    let b = edited_plugin(&a, |p| p["params"] = json!({}));
    add("volume_removed", a, b);

    let file_plugin = |ty: &str, field: &str, value: &str| {
        let mut p = plugin("t1:m", ty, "m");
        p[field] = json!(value);
        with_plugin("t1", p)
    };
    let nam = file_plugin("studio_nam", "namFile", "/lib/amp-a.nam");
    add(
        "nam_model",
        nam.clone(),
        edited_plugin(&nam, |p| p["namFile"] = json!("/lib/amp-b.nam")),
    );
    add(
        "nam_ir",
        nam.clone(),
        edited_plugin(&nam, |p| p["irFile"] = json!("/lib/irs/cab.wav")),
    );
    add(
        "nam_dropped",
        nam.clone(),
        edited_plugin(&nam, |p| p["namFile"] = json!("")),
    );
    let sfz = file_plugin("studio_sfz", "sfzFile", "/instruments/a/piano.sfz");
    add(
        "sfz_pick",
        sfz.clone(),
        edited_plugin(&sfz, |p| p["sfzFile"] = json!("/instruments/b/piano.sfz")),
    );
    add(
        "sfz_dropped",
        sfz.clone(),
        edited_plugin(&sfz, |p| p["sfzFile"] = json!("")),
    );
    let surge = file_plugin("studio_surge", "surgePatch", "/surge/Bell Pad.fxp");
    add(
        "surge_pick",
        surge.clone(),
        edited_plugin(&surge, |p| p["surgePatch"] = json!("/surge/Bass 2.fxp")),
    );
    add(
        "surge_dropped",
        surge.clone(),
        edited_plugin(&surge, |p| p["surgePatch"] = json!("")),
    );

    let mut bass = track("t1", "Bass");
    let mut comp = plugin("t1:comp", "vst3", "Comp");
    comp["path"] = json!("/presets/a.vstpreset");
    comp["sidechainFrom"] = json!("kick");
    bass["plugins"] = json!([comp]);
    let a = song(json!([
        bass,
        track("kick", "Kick"),
        track("snare", "Snare")
    ]));
    add(
        "preset_pick",
        a.clone(),
        edited_plugin(&a, |p| p["path"] = json!("/presets/b.vstpreset")),
    );
    add(
        "sidechain_aimed",
        a.clone(),
        edited_plugin(&a, |p| p["sidechainFrom"] = json!("snare")),
    );
    add(
        "preset_dropped",
        a.clone(),
        edited_plugin(&a, |p| p["path"] = json!("")),
    );

    let mut amp = plugin("m:amp", "studio_nam", "amp");
    amp["namFile"] = json!("/lib/a.nam");
    let a = master(json!([amp]));
    let mut b = a.clone();
    b["masterPlugins"][0]["namFile"] = json!("/lib/b.nam");
    add("master_file_move", a, b);

    let fx = with_plugin("t1", plugin("t1:b1", "vst3", "Reverb A"));
    add(
        "plugin_swap",
        fx.clone(),
        edited_plugin(&fx, |p| p["name"] = json!("Reverb B")),
    );
    add(
        "pattern_edit",
        pattern_lane("s(\"bd sn\")", "pad"),
        pattern_lane("s(\"bd*2 sn\")", "pad"),
    );
    add(
        "pattern_label",
        pattern_lane("s(\"bd\")", "pad"),
        pattern_lane("s(\"bd\")", "kit"),
    );
    plugin_cases(&mut add);
    clip_cases(&mut add);
    track_cases(&mut add);
    send_cases(&mut add);
    master_cases(&mut add);
    // A case edits its documents after the parse, so the plan each carries is made again from what it holds.
    for (_, a, z) in &mut out {
        for doc in [a, z] {
            doc["sendPlan"] = plan_json(doc);
        }
    }
    out
}

type Add<'a> = dyn FnMut(&'static str, Value, Value) + 'a;

fn plugin_cases(add: &mut Add) {
    let one = |ids: &[&str]| {
        let mut t = track("t1", "FX");
        t["plugins"] = Value::Array(
            ids.iter()
                .map(|i| plugin(&format!("t1:{i}"), "vst3", i))
                .collect(),
        );
        song(json!([t]))
    };
    add("plugin_add", one(&["b1"]), one(&["b1", "b2"]));
    add("plugin_remove", one(&["b1", "b2"]), one(&["b1"]));
    add(
        "plugins_in_chain_order",
        song(json!([track("t1", "Gtr")])),
        {
            let mut t = track("t1", "Gtr");
            t["plugins"] = json!([
                plugin("t1:s", "4osc", "Synth"),
                plugin("t1:amp", "studio_nam", "Amp")
            ]);
            song(json!([t]))
        },
    );
    let base = one(&["b1"]);
    let mut side = base.clone();
    let mut p = plugin("t1:b2", "4osc", "4OSC");
    p["sidechainFrom"] = json!("t2");
    side["tracks"][0]["plugins"]
        .as_array_mut()
        .unwrap()
        .push(parsed(json!({"tracks": [{"plugins": [p]}]}))["tracks"][0]["plugins"][0].clone());
    add("plugin_add_sidechained", base.clone(), side);
    let mut also = one(&["b1", "b2"]);
    also["tracks"]
        .as_array_mut()
        .unwrap()
        .push(song(json!([track("t2", "Bass")]))["tracks"][0].clone());
    add("plugin_and_track_added", base, also);

    let mut a = track("t1", "Bass");
    let mut comp = plugin("t1:comp", "compressor", "Comp");
    comp["sidechainFrom"] = json!("kick");
    a["plugins"] = json!([comp]);
    let a = song(json!([a]));
    let mut b = a.clone();
    b["tracks"]
        .as_array_mut()
        .unwrap()
        .push(song(json!([track("kick", "Kick")]))["tracks"][0].clone());
    add("sidechain_source_arrives", a, b);

    let mut rack = plugin("t1:rack", "sampler", "Rack");
    rack["rack"] = json!([{"symbol": "BD", "note": 36, "clip": "/s/bd.wav"}, {"symbol": "SD", "note": 38, "clip": "/s/sd.wav"}]);
    let a = with_plugin("t1", rack);
    add(
        "rack_remap",
        a.clone(),
        edited_plugin(&a, |p| p["rack"][1]["note"] = json!(40)),
    );

    let dsp = with_plugin("t1", {
        let mut p = plugin("t1:f", "studio_dsp_graph", "DSP Graph");
        p["dspGraph"] = json!("{\"nodes\":[1]}");
        p
    });
    add(
        "dsp_graph_edit",
        dsp.clone(),
        edited_plugin(&dsp, |p| p["dspGraph"] = json!("{\"nodes\":[2]}")),
    );
    let mut auto = track("t1", "Synth");
    auto["plugins"] = json!([plugin("t1:f", "4osc", "Synth")]);
    let a = song(json!([auto]));
    let mut b = a.clone();
    b["tracks"][0]["automation"] = json!([{"param": "cutoff", "pluginId": "t1:f", "bipolar": false, "points": [[0.0, 0.1], [4.0, 0.9]]}]);
    add("automation_lane", a, b);
}

fn clip_cases(add: &mut Add) {
    let a = clip_song();
    let moved = |edit: &dyn Fn(&mut Value)| {
        let mut b = a.clone();
        edit(&mut b["tracks"][0]["clips"][0]);
        b
    };
    add("clip_moved", a.clone(), moved(&|c| c["start"] = json!(4.0)));
    add(
        "clip_disabled",
        a.clone(),
        moved(&|c| c["disabled"] = json!(true)),
    );
    add(
        "clip_length",
        a.clone(),
        moved(&|c| c["length"] = json!(8.0)),
    );
    add(
        "clip_offset",
        a.clone(),
        moved(&|c| c["offset"] = json!(2.0)),
    );
    add(
        "clip_source_from",
        a.clone(),
        moved(&|c| c["sourceFrom"] = json!(1.5)),
    );
    add(
        "clip_source_to",
        a.clone(),
        moved(&|c| c["sourceTo"] = json!(3.0)),
    );
    add(
        "clip_loop_start",
        a.clone(),
        moved(&|c| c["loopStart"] = json!(1.0)),
    );
    add(
        "clip_loop_end",
        a.clone(),
        moved(&|c| c["loopEnd"] = json!(4.0)),
    );
    add(
        "clip_warp_algorithm",
        a.clone(),
        moved(&|c| c["warp"]["algorithm"] = json!("slice")),
    );
    add(
        "clip_warp_markers",
        a.clone(),
        moved(&|c| c["warp"]["markers"] = json!([[0.0, 0.0], [4.0, 2.0]])),
    );
    add(
        "clip_fade_and_gain",
        a.clone(),
        moved(&|c| {
            c["fadeIn"] = json!(0.5);
            c["gainDb"] = json!(-3.0);
            c["crossfade"]["in"] = json!(true);
        }),
    );
    let note = |key: i64, vel: f64, time: f64| json!({"time": time, "duration": 0.5, "key": key, "vel": vel});
    let with_notes = |notes: Value| {
        let mut b = a.clone();
        b["tracks"][0]["clips"][0] =
            parsed(json!({"tracks": [{"clips": [{"id": "c1", "type": "midi", "notes": notes}]}]}))
                ["tracks"][0]["clips"][0]
                .clone();
        b
    };
    add(
        "clip_note_added",
        a.clone(),
        with_notes(json!([note(36, 1.0, 0.0)])),
    );
    add(
        "clip_note_pair",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([note(36, 1.0, 0.0), note(38, 0.8, 1.0)])),
    );
    add(
        "clip_note_removed",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([])),
    );
    add(
        "clip_note_velocity",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([note(36, 0.4, 0.0)])),
    );
    add(
        "clip_note_time",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([note(36, 1.0, 2.0)])),
    );
    add(
        "clip_note_key",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([note(38, 1.0, 0.0)])),
    );
    add(
        "clip_notes_same",
        with_notes(json!([note(36, 1.0, 0.0)])),
        with_notes(json!([note(36, 1.0, 0.0)])),
    );
    add("clip_added_and_removed", a.clone(), {
        let mut b = a.clone();
        b["tracks"][0]["clips"] = json!([]);
        b["tracks"][0]["clips"].as_array_mut().unwrap().push(
            parsed(json!({"tracks": [{"clips": [clip("c2", 8.0)]}]}))["tracks"][0]["clips"][0]
                .clone(),
        );
        b
    });
}

fn track_cases(add: &mut Add) {
    add("removals_before_adds", tracks(&["t1"]), tracks(&["t2"]));
    add(
        "track_removed",
        tracks(&["t1", "t2", "t3"]),
        tracks(&["t2", "t3"]),
    );
    add("last_track_removed", tracks(&["t1", "t2"]), tracks(&["t1"]));
    let a = tracks(&["t1"]);
    let mut b = tracks(&["t1", "t2"]);
    b["tracks"][1]["clips"] =
        parsed(json!({"tracks": [{"clips": [clip("c1", 0.0)]}]}))["tracks"][0]["clips"].clone();
    b["tracks"][1]["plugins"] = parsed(
        json!({"tracks": [{"plugins": [plugin("t2:s", "4osc", "Synth")]}]}),
    )["tracks"][0]["plugins"]
        .clone();
    add("track_added_at_end", a, b);
    add(
        "track_inserted_mid_song",
        tracks(&["t1", "t3"]),
        tracks(&["t1", "t2", "t3"]),
    );
    add(
        "track_reorder",
        tracks(&["t1", "t2"]),
        tracks(&["t2", "t1"]),
    );
    let a = tracks(&["t1"]);
    let mut b = a.clone();
    b["tracks"][0]["inputChannels"] = json!([1, 2]);
    b["tracks"][0]["inputGain"] = json!(-3.5);
    b["tracks"][0]["outputChannels"] = json!([3, 4]);
    add("track_input_output", a.clone(), b);
    let mut c = tracks(&["t1", "t2"]);
    c["tracks"][1]["inputChannels"] = json!([5]);
    c["tracks"][1]["outputChannels"] = json!([7, 8]);
    add("track_added_with_io", tracks(&["t1"]), c);
}

fn send_cases(add: &mut Add) {
    let a = sending(0.5, false);
    let mut b = a.clone();
    b["tracks"][2]["sends"] = json!([{"to": "fx", "level": 0.3, "enabled": true}]);
    add("send_added", a.clone(), b);
    add("send_level", a.clone(), sending(0.8, false));
    add("mute_a_sender", a.clone(), sending(0.5, true));
    let mut b = a.clone();
    b["tracks"][2]["mute"] = json!(true);
    add("mute_a_non_sender", a, b);
    add("tap_pair", taps(0, false), taps(1, false));
    add("tap_fed", taps(1, false), taps(1, true));
    add("tap_repaired", taps(1, true), taps(2, true));
    add("tap_unchanged", taps(1, true), taps(1, true));
}

fn master_cases(add: &mut Add) {
    let one = || master(json!([plugin("m1", "4osc", "Comp")]));
    add("master_absent", master(json!([])), master(json!([])));
    add("master_added", master(json!([])), one());
    add("master_removed", one(), master(json!([])));
    let mut with_param = plugin("m1", "4osc", "Comp");
    with_param["params"] = json!({"Threshold": -12.0});
    let a = master(json!([with_param]));
    add("master_unchanged", a.clone(), a.clone());
    let mut b = a.clone();
    b["masterPlugins"][0]["params"]["Threshold"] = json!(-6.0);
    add("master_param", a, b);
    add(
        "master_reorder",
        master(json!([
            plugin("m1", "4osc", "Comp"),
            plugin("m2", "4osc", "EQ")
        ])),
        master(json!([
            plugin("m2", "4osc", "EQ"),
            plugin("m1", "4osc", "Comp")
        ])),
    );
    let mut b = one();
    b["masterPlugins"][0]["enabled"] = json!(false);
    add("master_bypass", one(), b);
}
