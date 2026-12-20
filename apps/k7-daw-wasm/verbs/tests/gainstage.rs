// gainstage.rs — `track gainstage` on a new project: each source rendered alone, measured, and the module after it given its input volume.
// A reader would get wrong what answers the routes: a closure standing in for the backend, the measure given per test; strudel lanes render too.

mod support;

use serde_json::{Value as Json, json};
use support::{Project, Ran, wav};

const JOB: &str = "/jobs/j1";

const STRIP_MODULES: [&str; 5] = [
    "modules/instruments/synth/surge-xt",
    "modules/audio/eq",
    "modules/audio/compressor",
    "modules/audio/channel-saturator",
    "modules/audio/reverb",
];

fn project() -> Project {
    let mut p = Project::scaffolded("song").with_core_parts(&STRIP_MODULES);
    p.job_file(JOB, "mix.wav", &wav(2.0));
    p
}

/// `line` run with the backend answering every route and the source measuring `peak` and `rms`.
fn staged(p: &mut Project, line: &str, peak: f64, rms: Json, renders: &mut Vec<usize>) -> Ran {
    p.answered(line, |c| match c["route"].as_str() {
        Some("POST /verb-host/engine") => json!({}),
        Some("POST /verb-host/render") => {
            renders.push(c["args"]["doc"]["tracks"].as_array().map_or(0, Vec::len));
            json!({ "job": "j1", "dir": JOB, "manifest": { "mix": "mix.wav", "stems": [] }, "files": [{ "out": "mix.wav", "len": 100 }] })
        }
        Some("POST /verb-host/peak") => {
            assert!(c["args"]["file"].as_str().is_some_and(|f| f.contains("renders/gainstage-")));
            json!({ "db": peak, "rms": rms })
        }
        r => panic!("unexpected {r:?}"),
    })
}

/// The text of the chain item that names `extends`, from its id to the next item.
fn line_of(text: &str, extends: &str) -> String {
    let at = text
        .find(&format!("extends(\"{extends}\")"))
        .unwrap_or_else(|| panic!("no {extends} in\n{text}"));
    let rest = &text[at..];
    rest[..rest
        .find("\n  id(")
        .or_else(|| rest.find("\n  to("))
        .unwrap_or(rest.len())]
        .to_owned()
}

fn eq_line(p: &Project) -> String {
    line_of(&p.text("chains/melody.k7x"), "@k7-core/audio/eq")
}

#[test]
fn a_lane_s_processing_takes_its_source_at_the_target() {
    let mut p = project();
    let mut renders = Vec::new();
    let ran = staged(&mut p, "track gainstage all", -14.0, json!(-24.0), &mut renders);
    assert_eq!(renders, [1, 1, 1], "each lane renders alone");
    assert!(eq_line(&p).contains("input_volume(6)"), "{}", eq_line(&p));
    let synth = line_of(&p.text("chains/melody.k7x"), "@k7-core/instruments/synth/surge-xt");
    assert!(!synth.contains("volume"), "the source is untouched: {synth}");
    assert!(
        !p.exists("renders/gainstage-melody.wav"),
        "the measured render is deleted"
    );
    let mut log = ran.answer.log.clone();
    log.sort();
    assert_eq!(
        log,
        [
            "kit: -24 dB RMS, peak -14 dB — eq input +6 dB",
            "melody: -24 dB RMS, peak -14 dB — eq input +6 dB",
            "pad: -24 dB RMS, peak -14 dB — eq input +6 dB",
        ]
    );
    p.undo(&ran);
    assert_eq!(p.files(), ran.before);
}

#[test]
fn the_peak_holds_the_trim_under_the_ceiling_and_a_target_moves_it() {
    let mut p = project();
    staged(&mut p, "track gainstage melody", -8.0, json!(-30.0), &mut Vec::new());
    assert!(eq_line(&p).contains("input_volume(2)"), "{}", eq_line(&p));
    staged(
        &mut p,
        "track gainstage melody -20",
        -14.0,
        json!(-12.0),
        &mut Vec::new(),
    );
    assert!(eq_line(&p).contains("input_volume(-8)"), "{}", eq_line(&p));
}

#[test]
fn a_silent_source_and_a_failed_render_leave_the_lane_as_it_is() {
    let mut p = project();
    let ran = staged(&mut p, "track gainstage melody", -100.0, Json::Null, &mut Vec::new());
    assert_eq!(ran.answer.log.len(), 1);
    assert!(
        ran.answer.log[0].ends_with("plays nothing — left as it is"),
        "{:?}",
        ran.answer.log
    );
    assert_eq!(ran.before, ran.after);
    let failed = p.answered("track gainstage melody", |c| match c["route"].as_str() {
        Some("POST /verb-host/render") => json!({ "error": "render timed out" }),
        _ => json!({}),
    });
    assert_eq!(failed.answer.log, ["melody: the render failed — render timed out"]);
    assert_eq!(failed.before, failed.after);
}

#[test]
fn a_bad_line_is_refused() {
    let mut p = project();
    p.refused("track gainstage ghost", "gainstage: no track \"ghost\"");
    p.refused(
        "track gainstage melody -2",
        "gainstage: the target is a level in dB RMS from -40 to -6\nusage: track gainstage <track>|all [<dB RMS>]  (default -18)",
    );
    p.refused(
        "track gainstage live",
        "gainstage: \"live\" is a group, with no source of its own — stage its members",
    );
}

#[test]
fn an_audio_lane_is_its_own_source_and_its_first_module_takes_the_trim() {
    let mut p = Project::open("cold-normalize").with_core();
    p.job_file(JOB, "mix.wav", &wav(2.0));
    let ran = p.ok_answered("track gainstage drums", |c| match c["route"].as_str() {
        Some("POST /verb-host/render") => {
            assert_eq!(c["args"]["doc"]["tracks"].as_array().map_or(0, Vec::len), 1);
            json!({ "job": "j1", "dir": JOB, "manifest": { "mix": "mix.wav", "stems": [] }, "files": [{ "out": "mix.wav", "len": 100 }] })
        }
        Some("POST /verb-host/peak") => {
            assert!(c["args"]["file"].as_str().is_some_and(|f| f.ends_with("renders/gainstage-drums.wav")));
            json!({ "db": -3.0, "rms": -9.5 })
        }
        _ => json!({}),
    });
    assert_eq!(
        ran.answer.log,
        ["drums: -9.5 dB RMS, peak -3 dB — normalize input -8.5 dB"]
    );
    assert!(
        p.text("nodes/norm.k7x").contains("input_volume(-8.5)"),
        "{}",
        p.text("nodes/norm.k7x")
    );
}

#[test]
fn a_strudel_lane_renders_its_pattern_over_a_span_of_bars() {
    let mut p = project();
    let mut doc = Json::Null;
    let ran = p.answered("track gainstage pad", |c| match c["route"].as_str() {
        Some("POST /verb-host/render") => {
            doc = c["args"]["doc"].clone();
            json!({ "job": "j1", "dir": JOB, "manifest": { "mix": "mix.wav", "stems": [] }, "files": [{ "out": "mix.wav", "len": 100 }] })
        }
        Some("POST /verb-host/peak") => json!({ "db": -8.0, "rms": -21.0 }),
        _ => json!({}),
    });
    let pad = &doc["tracks"][0];
    let types: Vec<&str> = pad["plugins"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|p| p["type"].as_str())
        .collect();
    assert_eq!(types, ["studio_pattern", "Surge XT"], "the pattern stays with its lane");
    let clips = pad["clips"].as_array().unwrap();
    assert_eq!(clips.len(), 1);
    assert_eq!(
        (clips[0]["type"].as_str(), clips[0]["length"].as_f64()),
        (Some("midi"), Some(32.0)),
        "eight bars of 4/4"
    );
    assert!(clips[0]["notes"].as_array().unwrap().is_empty());
    assert_eq!(ran.answer.log, ["pad: -21 dB RMS, peak -8 dB — eq input +2 dB"]);
}
