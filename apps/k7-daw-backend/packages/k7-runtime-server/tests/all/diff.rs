//! diff.rs — the ProjectDoc diff: each case of the corpus (`diff_cases.rs`) asserted on, and the corpus written
//! as the golden file the C++ engine's shadow reads. Every case pins a property that would silently break playback.

use crate::diff_cases::corpus;
use k7_runtime_server::diff::{Diff, Kind, describe, diff, plan_sends};
use serde_json::{Value, json};

fn run(name: &str) -> Diff {
    let (_, a, b) = corpus()
        .into_iter()
        .find(|(n, ..)| *n == name)
        .unwrap_or_else(|| panic!("no case {name}"));
    diff(&a, &b)
}

fn count(d: &Diff, k: Kind) -> usize {
    d.changes.iter().filter(|c| c.kind == k).count()
}

fn has(d: &Diff, k: Kind) -> bool {
    count(d, k) > 0
}

fn first(d: &Diff, k: Kind) -> Option<usize> {
    d.changes.iter().position(|c| c.kind == k)
}

/// Exactly one change, of this kind.
fn only(d: &Diff, k: Kind) -> bool {
    d.changes.len() == 1 && has(d, k)
}

#[test]
fn the_same_document_changes_nothing() {
    let d = run("identical");
    assert!(d.changes.is_empty() && !d.needs_full_rebuild());
}

#[test]
fn globals_are_single_changes_and_only_the_sample_rate_rebuilds() {
    let d = run("tempo");
    assert!(
        only(&d, Kind::TempoChanged)
            && d.changes[0].double_value == 140.0
            && !d.needs_full_rebuild()
    );
    assert_eq!(d.changes[0].text, "tempo -> 140 bpm");
    let d = run("sample_rate");
    assert!(has(&d, Kind::SampleRateChanged) && d.needs_full_rebuild());
    let d = run("time_signature");
    assert!(
        only(&d, Kind::TimeSignatureChanged) && (d.changes[0].int_a, d.changes[0].int_b) == (3, 4)
    );
    let d = run("master_volume");
    assert!(only(&d, Kind::MasterVolumeChanged) && !d.needs_full_rebuild());
    assert_eq!(d.changes[0].text, "master -> -6 dB");
}

#[test]
fn a_rename_is_not_a_readd_and_a_mute_is_in_place() {
    let d = run("rename");
    assert!(
        only(&d, Kind::TrackRenamed) && !has(&d, Kind::TrackAdded) && !has(&d, Kind::TrackRemoved)
    );
    let d = run("mute");
    assert!(only(&d, Kind::TrackParamsChanged) && !d.needs_full_rebuild());
}

#[test]
fn a_param_drift_is_live_and_a_removed_engine_stage_returns_to_neutral() {
    let d = run("param_drift");
    assert!(only(&d, Kind::PluginParamChanged) && !d.needs_full_rebuild());
    assert_eq!(
        (d.changes[0].param_name.as_str(), d.changes[0].param_value),
        ("cutoff", 0.8)
    );
    assert_eq!(d.changes[0].text, "~ t1: cutoff = 0.8");
    let d = run("mix_removed");
    assert!(only(&d, Kind::PluginParamChanged) && !d.needs_full_rebuild());
    assert_eq!(
        (d.changes[0].param_name.as_str(), d.changes[0].param_value),
        ("@mix", 1.0)
    );
    let d = run("volume_removed");
    assert_eq!(d.changes.len(), 2);
    assert!(
        d.changes
            .iter()
            .all(|c| c.kind == Kind::PluginParamChanged && c.param_value == 0.0)
    );
}

#[test]
fn a_file_a_module_loads_reloads_the_instance_and_dropping_one_replaces_it() {
    for name in [
        "nam_model",
        "nam_ir",
        "sfz_pick",
        "surge_pick",
        "preset_pick",
        "sidechain_aimed",
        "rack_remap",
    ] {
        let d = run(name);
        assert!(
            has(&d, Kind::PluginReloaded) && !has(&d, Kind::PluginRemoved),
            "{name}"
        );
        assert!(!d.needs_full_rebuild(), "{name}");
    }
    for name in ["nam_dropped", "sfz_dropped", "surge_dropped"] {
        let d = run(name);
        assert!(
            has(&d, Kind::PluginRemoved) && has(&d, Kind::PluginAdded),
            "{name}"
        );
    }
    assert!(has(&run("preset_dropped"), Kind::PluginRemoved));
    assert!(has(&run("master_file_move"), Kind::MasterChainChanged));
}

#[test]
fn a_swapped_plugin_is_a_replace_remove_first_and_no_rebuild() {
    let d = run("plugin_swap");
    assert!(has(&d, Kind::PluginAdded) && !d.needs_full_rebuild());
    assert_eq!(d.changes[0].kind, Kind::PluginRemoved);
}

#[test]
fn a_pattern_save_is_in_place_and_its_label_is_identity() {
    let d = run("pattern_edit");
    assert!(only(&d, Kind::PatternChanged) && !d.needs_full_rebuild());
    assert_eq!(
        d.changes[0].plugin.as_ref().unwrap()["patternSource"],
        "s(\"bd*2 sn\")"
    );
    let d = run("pattern_label");
    assert!(
        has(&d, Kind::PluginRemoved)
            && has(&d, Kind::PluginAdded)
            && !has(&d, Kind::PatternChanged)
    );
}

#[test]
fn plugins_come_and_go_in_place_in_chain_order() {
    for name in ["plugin_add", "plugin_remove", "plugin_add_sidechained"] {
        assert!(!run(name).needs_full_rebuild(), "{name}");
    }
    assert!(
        has(&run("plugin_add"), Kind::PluginAdded) && !has(&run("plugin_add"), Kind::PluginRemoved)
    );
    assert!(has(&run("plugin_remove"), Kind::PluginRemoved));
    let d = run("plugin_and_track_added");
    assert!(has(&d, Kind::TrackAdded) && !d.needs_full_rebuild());
    let d = run("plugins_in_chain_order");
    let ids: Vec<&str> = d
        .changes
        .iter()
        .filter(|c| c.kind == Kind::PluginAdded)
        .map(|c| c.plugin.as_ref().unwrap()["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, ["t1:s", "t1:amp"]);
}

#[test]
fn a_clip_is_moved_by_every_field_read_at_insert_time() {
    assert!(only(&run("clip_moved"), Kind::ClipMoved));
    let d = run("clip_disabled");
    assert!(only(&d, Kind::ClipMoved) && !d.needs_full_rebuild());
    assert!(only(
        &diff(&corpus_to("clip_disabled"), &corpus_from("clip_disabled")),
        Kind::ClipMoved
    ));
    for name in [
        "clip_length",
        "clip_offset",
        "clip_source_from",
        "clip_source_to",
        "clip_loop_start",
        "clip_loop_end",
        "clip_warp_algorithm",
        "clip_warp_markers",
        "clip_fade_and_gain",
        "clip_note_added",
        "clip_note_pair",
        "clip_note_removed",
        "clip_note_velocity",
        "clip_note_time",
        "clip_note_key",
    ] {
        assert!(only(&run(name), Kind::ClipMoved), "{name}");
    }
    assert!(run("clip_notes_same").changes.is_empty());
    let d = run("clip_added_and_removed");
    assert!(has(&d, Kind::ClipRemoved) && has(&d, Kind::ClipAdded));
    assert!(first(&d, Kind::ClipRemoved) < first(&d, Kind::ClipAdded));
}

fn corpus_from(name: &str) -> Value {
    corpus().into_iter().find(|(n, ..)| *n == name).unwrap().1
}

fn corpus_to(name: &str) -> Value {
    corpus().into_iter().find(|(n, ..)| *n == name).unwrap().2
}

#[test]
fn removals_come_before_adds_and_a_track_going_rebuilds() {
    let d = run("removals_before_adds");
    assert!(
        first(&d, Kind::TrackRemoved) < first(&d, Kind::TrackAdded)
            && first(&d, Kind::TrackRemoved).is_some()
    );
    for name in ["track_removed", "last_track_removed"] {
        let d = run(name);
        assert!(
            has(&d, Kind::TrackRemoved) && d.needs_full_rebuild(),
            "{name}"
        );
    }
}

#[test]
fn a_track_added_at_the_end_is_in_place_and_one_inserted_or_moved_rebuilds() {
    let d = run("track_added_at_end");
    assert!(
        [Kind::TrackAdded, Kind::ClipAdded, Kind::PluginAdded]
            .iter()
            .all(|k| has(&d, *k))
    );
    assert!(!d.needs_full_rebuild());
    for name in ["track_inserted_mid_song", "track_reorder"] {
        let d = run(name);
        assert!(
            has(&d, Kind::TracksReordered) && d.needs_full_rebuild(),
            "{name}"
        );
    }
    let d = run("sidechain_source_arrives");
    assert!(has(&d, Kind::PluginReloaded) && !d.needs_full_rebuild());
}

#[test]
fn a_track_arrives_with_its_input_and_its_pair() {
    let d = run("track_added_with_io");
    let kinds: Vec<Kind> = d.changes.iter().map(|c| c.kind).collect();
    assert_eq!(
        kinds,
        [
            Kind::TrackAdded,
            Kind::TrackInputChanged,
            Kind::TrackOutputChanged
        ]
    );
    let d = run("track_input_output");
    assert_eq!(
        d.changes[0].text,
        "~ track t1 input 1+2 monitor=auto gain=-3.5dB"
    );
    assert_eq!(d.changes[1].text, "~ track t1 output 3+4");
}

#[test]
fn a_dsp_graph_is_part_of_identity_and_automation_is_replaced_whole() {
    let d = run("dsp_graph_edit");
    assert!(
        first(&d, Kind::PluginRemoved) < first(&d, Kind::PluginAdded) && has(&d, Kind::PluginAdded)
    );
    assert!(only(&run("automation_lane"), Kind::AutomationChanged));
}

#[test]
fn a_routing_change_rebuilds_and_a_level_alone_is_in_place() {
    let d = run("send_added");
    assert!(has(&d, Kind::SendsRewired) && d.needs_full_rebuild());
    let d = run("send_level");
    assert!(
        has(&d, Kind::SendLevelChanged) && !has(&d, Kind::SendsRewired) && !d.needs_full_rebuild()
    );
    assert!(run("mute_a_sender").needs_full_rebuild());
    assert!(!run("mute_a_non_sender").needs_full_rebuild());
}

#[test]
fn a_tap_routed_to_a_pair_or_a_track_fed_by_one_is_a_rebuild() {
    for name in ["tap_pair", "tap_fed", "tap_repaired"] {
        assert!(run(name).needs_full_rebuild(), "{name}");
    }
    assert!(!run("tap_unchanged").needs_full_rebuild());
}

#[test]
fn the_plan_numbers_buses_per_destination_and_the_first_sender_wires_the_return() {
    let mut doc = corpus_to("mute_a_sender");
    doc["tracks"][0]["sends"]
        .as_array_mut()
        .unwrap()
        .push(json!({"to": "b", "level": 0.2, "enabled": true}));
    doc["tracks"][2]["sends"] = json!([{"to": "fx", "level": 0.3, "enabled": true}]);
    let plan = plan_sends(&doc);
    assert_eq!(plan.len(), 3);
    assert!(plan[0].routing && plan[0].bus == 0);
    assert!(!plan[1].routing && plan[1].bus == 1 && plan[1].first_on_bus);
    assert!(!plan[2].routing && plan[2].bus == 2 && plan[2].first_on_bus);
}

#[test]
fn a_duplicate_key_is_diffed_as_one_and_said_so() {
    let mut doc = corpus_from("rename");
    let twin = doc["tracks"][0].clone();
    doc["tracks"].as_array_mut().unwrap().push(twin);
    let d = diff(&doc, &doc.clone());
    assert!(d.changes.is_empty());
    assert!(
        d.warnings.iter().any(|w| w.contains("track:t1")),
        "{:?}",
        d.warnings
    );
}

#[test]
fn the_master_chain_is_compared_whole_and_set_in_place() {
    assert!(!has(&run("master_absent"), Kind::MasterChainChanged));
    for name in ["master_added", "master_removed", "master_reorder"] {
        let d = run(name);
        assert!(
            has(&d, Kind::MasterChainChanged) && d.needs_full_rebuild(),
            "{name}"
        );
    }
    assert!(!has(&run("master_unchanged"), Kind::MasterChainChanged));
    let d = run("master_param");
    assert!(only(&d, Kind::PluginParamChanged) && !d.needs_full_rebuild());
    assert_eq!(
        (d.changes[0].plugin_id.as_str(), d.changes[0].param_value),
        ("m1", -6.0)
    );
    assert!(d.changes[0].track_id.is_empty());
    let d = run("master_bypass");
    assert!(
        only(&d, Kind::PluginEnabledChanged) && !d.changes[0].enabled && !d.needs_full_rebuild()
    );
}

#[test]
fn a_rebuild_is_listed_without_snapshots_and_an_in_place_list_carries_them() {
    let rebuild: Value = serde_json::from_str(&run("track_removed").to_json()).unwrap();
    assert_eq!(rebuild["fullRebuild"], true);
    assert!(rebuild["changes"][0].get("track").is_none());
    let live: Value = serde_json::from_str(&run("rename").to_json()).unwrap();
    assert_eq!(live["fullRebuild"], false);
    assert_eq!(live["changes"][0]["track"]["name"], "Bass");
    assert_eq!(
        live["changes"][0]["text"],
        describe(&run("rename").changes[0])
    );
}

#[test]
fn the_corpus_is_the_golden_file_the_engine_shadow_reads() {
    let cases: Vec<Value> = corpus()
        .into_iter()
        .map(|(name, from, to)| {
            let list: Value = serde_json::from_str(&diff(&from, &to).to_json()).unwrap();
            json!({"name": name, "from": from, "to": to, "changes": list})
        })
        .collect();
    let got = format!(
        "{}\n",
        k7_runtime_server::wire::json::dump(&Value::Array(cases))
    );
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/diff_corpus.json");
    if std::env::var_os("K7_UPDATE_GOLDEN").is_some() {
        std::fs::write(path, &got).unwrap();
    }
    assert_eq!(
        got,
        std::fs::read_to_string(path).unwrap_or_default(),
        "run with K7_UPDATE_GOLDEN=1"
    );
}
