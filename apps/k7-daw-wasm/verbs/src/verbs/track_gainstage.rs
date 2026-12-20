// track_gainstage.rs — `track gainstage <track>|all [<dB>]`: a lane's source rendered alone, measured, and the level into its processing set to the target.
// A reader would get wrong where the trim lands: the input volume of the module AFTER the source, never the source nor the fader (docs/verbs/verbs.md).

use super::routes::{ENGINE, PEAK, call_or_throw, render_to};
use super::shared::{Done, join};
use crate::host::{Host, Thrown};
use k7x::edit::js_number;
use serde_json::{Value as Json, json};
use song::Cache;
use song::clips::Budget;
use song::clips::{ClipDoc, ClipKind};
use song::doc::ProjectDoc;
use song::freeze::{BUDGET, Edges, FreezePlan, freeze_cut, freeze_plans};
use song::graph::{GraphDoc, TrackType, load_graph};
use song::lanes::inputs::load_inputs;
use song::lanes::rig::Rig;
use song::modules::PortType;
use song_edit::js_text::str_to_number;
use song_edit::loader::roots_for;
use song_edit::project_edit::set_module_volume;

const USAGE: &str = "usage: track gainstage <track>|all [<dB RMS>]  (default -18)";
/// The average level a lane is brought to, in dBFS RMS: 0 VU on an analogue desk's usual alignment.
const TARGET: f64 = -18.0;
/// The loudest a source's peak may land, whatever its average asks.
const CEILING: f64 = -6.0;
/// The bounds the engine's input volume takes.
const RANGE: (f64, f64) = (-60.0, 12.0);
/// Where a measured render waits, deleted once read.
const SCRATCH: &str = "renders";
/// How long a strudel lane's pattern is rendered for, in bars.
const PATTERN_BARS: f64 = 8.0;

/// One lane to stage: its source, the module the trim lands on, and the plan that renders the source alone.
struct Stage {
    lane: String,
    source: String,
    into: String,
    label: String,
    plan: FreezePlan,
    /// A strudel lane has no clips, so its render is given a span to play its pattern over.
    pattern: bool,
}

/// The lanes to stage and the lines saying why the others are left.
type Planned = (Vec<Stage>, Vec<String>);

fn spent() -> Thrown {
    Thrown("gainstage: the graph is too large to walk".to_owned())
}

/// Makes sound from no audio: an instrument, or a player of its own files.
fn sounds(g: &GraphDoc<'_>, module: &str) -> bool {
    g.modules.get(module).is_some_and(|m| {
        m.outputs.iter().any(|o| o.kind == PortType::Audio) && !m.inputs.iter().any(|i| i.kind == PortType::Audio)
    })
}

/// The lane's source and the module after it, or why it has none.
fn stage_of(g: &GraphDoc<'_>, lane: &str) -> Result<(String, String, String), String> {
    let steps: Vec<&str> = g
        .chains
        .values()
        .find(|c| c.from.as_deref() == Some(lane))
        .map(|c| c.use_steps.iter().map(|s| s.module.as_str()).collect())
        .unwrap_or_default();
    let at = steps.iter().rposition(|m| sounds(g, m));
    let source = at.map_or(lane, |i| steps[i]);
    let Some(into) = steps.get(at.map_or(0, |i| i + 1)) else {
        return Err("nothing after its source takes a level — its fader is the only gain".to_owned());
    };
    let label = g
        .modules
        .get(*into)
        .and_then(|m| m.extends)
        .map_or_else(|| (*into).to_owned(), |e| e.rsplit('/').next().unwrap_or(e).to_owned());
    Ok((source.to_owned(), (*into).to_owned(), label))
}

/// The lanes named, each staged or set aside with its reason.
fn plan(h: &Host, which: &str) -> Result<Result<Planned, String>, Thrown> {
    let roots = roots_for(&*h.fs, &h.env, &h.song_path);
    let mut cache = Cache::new();
    let inputs = load_inputs(&*h.fs, &mut cache, &roots, Rig::default()).map_err(|e| Thrown(e.to_string()))?;
    let g = load_graph(&*h.fs, &mut cache, &roots, &inputs).map_err(|e| Thrown(format!("{e:?}")))?;
    let lanes: Vec<&str> = if which == "all" {
        g.tracks
            .iter()
            .filter(|(_, t)| t.kind != TrackType::Group)
            .map(|(n, _)| *n)
            .collect()
    } else if g.tracks.get(which).is_some_and(|t| t.kind == TrackType::Group) {
        return Ok(Err(format!(
            "\"{which}\" is a group, with no source of its own — stage its members"
        )));
    } else if g.tracks.contains_key(which) {
        vec![which]
    } else {
        return Ok(Err(format!("no track \"{which}\"")));
    };
    let edges = Edges::of(&g.chains);
    let is_lane = |n: &str| g.tracks.contains_key(n);
    let mut budget = Budget::new(BUDGET);
    let (mut stages, mut aside) = (Vec::new(), Vec::new());
    for lane in lanes {
        let (source, into, label) = match stage_of(&g, lane) {
            Ok(s) => s,
            Err(why) => {
                aside.push(format!("{lane}: {why} — left as it is"));
                continue;
            }
        };
        let render = format!("{SCRATCH}/gainstage-{}.wav", lane.replace([':', '/'], "-"));
        let at = [(source.clone(), render)];
        let Some(plan) = freeze_plans(&edges, &at, &is_lane, &mut budget)
            .ok_or_else(spent)?
            .into_iter()
            .next()
        else {
            aside.push(format!("{lane}: its source is on no chain — left as it is"));
            continue;
        };
        stages.push(Stage {
            lane: lane.to_owned(),
            source,
            into,
            label,
            plan,
            pattern: g.tracks[lane].kind == TrackType::Strudel,
        });
    }
    Ok(Ok((stages, aside)))
}

/// An empty MIDI clip of `PATTERN_BARS` on the lane: an edit renders as long as its clips, and a pattern has none.
fn span(doc: &mut ProjectDoc, lane: &str) {
    let beats_per_bar = f64::from(doc.time_sig_numerator) * 4.0 / f64::from(doc.time_sig_denominator.max(1));
    let Some(t) = doc.tracks.iter_mut().find(|t| t.id == lane) else {
        return;
    };
    t.clips.push(ClipDoc {
        id: "gainstage-span".to_owned(),
        kind: ClipKind::Midi,
        name: String::new(),
        source: String::new(),
        start: 0.0,
        length: PATTERN_BARS * beats_per_bar,
        offset: 0.0,
        source_from: None,
        source_to: None,
        fade_in: 0.0,
        fade_out: 0.0,
        gain_db: None,
        loop_start: 0.0,
        loop_end: 0.0,
        notes: Vec::new(),
        warp: None,
        warp_off: None,
        disabled: None,
        event: None,
        comp: None,
        crossfade: None,
        nest: None,
    });
}

/// The input volume that brings `rms` to `target` with the peak under the ceiling, to a tenth of a dB.
#[must_use]
pub fn trim_for(target: f64, rms: f64, peak: f64) -> f64 {
    let db = (target - rms).min(CEILING - peak).clamp(RANGE.0, RANGE.1);
    (db * 10.0).round() / 10.0
}

fn said(db: f64) -> String {
    let sign = if db > 0.0 { "+" } else { "" };
    format!("{sign}{} dB", js_number(db))
}

/// `track gainstage <track>|all [<dB>]` — each source rendered alone and the module after it set to take it at the target.
pub fn track_gainstage(a: &str, h: &mut Host) -> Done {
    let w: Vec<&str> = a.split_whitespace().collect();
    let target = match w.get(1).map(|t| str_to_number(t)) {
        None => TARGET,
        Some(t) if t.is_finite() && (-40.0..=-6.0).contains(&t) => t,
        Some(_) => {
            h.refuse([format!(
                "gainstage: the target is a level in dB RMS from -40 to -6\n{USAGE}"
            )]);
            return Ok(());
        }
    };
    let (Some(which), true) = (w.first(), w.len() <= 2) else {
        h.refuse([USAGE.to_owned()]);
        return Ok(());
    };
    let (stages, mut lines) = match plan(h, which)? {
        Ok(x) => x,
        Err(why) => {
            h.refuse([format!("gainstage: {why}")]);
            return Ok(());
        }
    };
    if stages.is_empty() {
        h.refuse(if lines.is_empty() {
            vec!["gainstage: no lane to stage".to_owned()]
        } else {
            lines
        });
        return Ok(());
    }
    // Stopped first, as a freeze is: a render under a rolling transport plays against it.
    call_or_throw(h, ENGINE, json!({ "op": "transport", "action": "stop" }))?;
    let p = h.project()?;
    let dir = h.song_path.clone();
    let mut changed = false;
    for s in stages {
        let mut cut = freeze_cut(&p, &s.plan, &mut Budget::new(BUDGET)).ok_or_else(spent)?;
        if s.pattern {
            span(&mut cut, &s.lane);
        }
        let file = join(&dir, &s.plan.render);
        if let Err(e) = render_to(h, &cut, &file)? {
            lines.push(format!("{}: the render failed — {e}", s.lane));
            continue;
        }
        let measured = h.call(PEAK, json!({ "file": file }))?;
        h.fs.remove(&file).map_err(|e| Thrown(e.to_string()))?;
        let v = match measured {
            Ok(v) => v,
            Err(f) => {
                lines.push(format!("{}: could not measure it — {}", s.lane, f.error));
                continue;
            }
        };
        let (Some(rms), Some(peak)) = (v.get("rms").and_then(Json::as_f64), v.get("db").and_then(Json::as_f64)) else {
            lines.push(format!("{}: {} plays nothing — left as it is", s.lane, s.source));
            continue;
        };
        let db = trim_for(target, rms, peak);
        set_module_volume(h.fs, &h.env, &dir, &s.into, "input", db).map_err(|e| Thrown(e.to_string()))?;
        changed = true;
        lines.push(format!(
            "{}: {} RMS, peak {} — {} input {}",
            s.lane,
            said((rms * 10.0).round() / 10.0),
            said((peak * 10.0).round() / 10.0),
            s.label,
            said(db)
        ));
    }
    h.log(lines);
    if changed {
        h.reload();
    }
    Ok(())
}
