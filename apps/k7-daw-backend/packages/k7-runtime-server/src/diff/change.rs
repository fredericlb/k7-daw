//! change.rs — one change of a song, the shape the engine reads (`engine/DocReader.cpp`), and the words the page
//! shows for it. The snapshots are the NEW state, copied, so an apply outlives the documents that made them.
//! What a reader gets wrong: `text` is made from the change itself once the list is complete, never by hand.

use super::fmt::g6;
use super::val::{f, list, s};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    TempoChanged,
    TimeSignatureChanged,
    MasterVolumeChanged,
    MasterChainChanged,
    SampleRateChanged,
    TrackAdded,
    TrackRemoved,
    TracksReordered,
    TrackRenamed,
    TrackParamsChanged,
    TrackInputChanged,
    TrackOutputChanged,
    ClipAdded,
    ClipRemoved,
    ClipMoved,
    PluginAdded,
    PluginRemoved,
    PluginParamChanged,
    PluginEnabledChanged,
    PatternChanged,
    PluginReloaded,
    AutomationChanged,
    SendsRewired,
    SendLevelChanged,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub kind: Kind,
    pub track_id: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plugin: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub automation: Option<Value>,
    pub param_name: String,
    pub param_value: f64,
    pub enabled: bool,
    pub double_value: f64,
    pub int_a: i64,
    pub int_b: i64,
    pub plugin_id: String,
}

impl Change {
    pub fn new(kind: Kind, track_id: &str) -> Change {
        Change {
            kind,
            track_id: track_id.to_owned(),
            text: String::new(),
            track: None,
            clip: None,
            plugin: None,
            automation: None,
            param_name: String::new(),
            param_value: 0.0,
            enabled: false,
            double_value: 0.0,
            int_a: 0,
            int_b: 0,
            plugin_id: String::new(),
        }
    }

    pub fn track(kind: Kind, t: &Value) -> Change {
        Change {
            track: Some(t.clone()),
            ..Change::new(kind, s(t, "id"))
        }
    }

    pub fn clip(kind: Kind, track_id: &str, c: &Value) -> Change {
        Change {
            clip: Some(c.clone()),
            ..Change::new(kind, track_id)
        }
    }

    pub fn plugin(kind: Kind, track_id: &str, p: &Value) -> Change {
        Change {
            plugin: Some(p.clone()),
            ..Change::new(kind, track_id)
        }
    }

    /// Whether this change cannot be applied in place: the song is built again.
    pub fn forces_rebuild(&self) -> bool {
        matches!(
            self.kind,
            Kind::SampleRateChanged
                | Kind::TrackRemoved
                | Kind::TracksReordered
                | Kind::SendsRewired
                | Kind::MasterChainChanged
        )
    }
}

fn channels(t: Option<&Value>, key: &str) -> Vec<String> {
    t.map(|t| {
        list(t, key)
            .iter()
            .map(|c| c.as_i64().unwrap_or(0).to_string())
            .collect()
    })
    .unwrap_or_default()
}

fn plugin_id(c: &Change) -> &str {
    c.plugin.as_ref().map_or("", |p| s(p, "id"))
}

/// The one-liner the page's log shows for a change.
pub fn describe(c: &Change) -> String {
    let t = &c.track_id;
    match c.kind {
        Kind::TempoChanged => format!("tempo -> {} bpm", g6(c.double_value)),
        Kind::MasterVolumeChanged => format!("master -> {} dB", g6(c.double_value)),
        Kind::MasterChainChanged => "~ master chain (full rebuild)".into(),
        Kind::TimeSignatureChanged => format!("time sig -> {}/{}", c.int_a, c.int_b),
        Kind::SampleRateChanged => format!("sample rate -> {} (full rebuild)", c.int_a),
        Kind::TrackAdded => format!("+ track {t}"),
        Kind::TrackRemoved => format!("- track {t} (full rebuild)"),
        Kind::TracksReordered => "~ tracks reordered (full rebuild)".into(),
        Kind::SendsRewired => "~ sends rewired (full rebuild)".into(),
        Kind::PluginReloaded => format!("~ {t}: {} reloaded", plugin_id(c)),
        Kind::SendLevelChanged => format!("~ {t}: send level"),
        Kind::TrackRenamed => format!("~ track {t} renamed"),
        Kind::TrackParamsChanged => format!("~ track {t} mute/solo"),
        Kind::TrackInputChanged => {
            let ch = channels(c.track.as_ref(), "inputChannels");
            if ch.is_empty() {
                return format!("~ track {t} input cleared");
            }
            let track = c.track.as_ref();
            let mut out = format!(
                "~ track {t} input {} monitor={}",
                ch.join("+"),
                track.map_or("", |x| s(x, "monitor"))
            );
            let gain = track.map_or(0.0, |x| f(x, "inputGain"));
            if gain != 0.0 {
                out += &format!(" gain={}dB", g6(gain));
            }
            out
        }
        Kind::TrackOutputChanged => {
            let ch = channels(c.track.as_ref(), "outputChannels");
            if ch.is_empty() {
                format!("~ track {t} output -> mix")
            } else {
                format!("~ track {t} output {}", ch.join("+"))
            }
        }
        Kind::ClipAdded => format!("+ clip on {t}"),
        Kind::ClipRemoved => format!("- clip on {t}"),
        Kind::ClipMoved => format!("~ clip on {t} moved"),
        Kind::PluginAdded => format!("+ plugin on {t}"),
        Kind::PluginRemoved => format!("- plugin on {t}"),
        Kind::PluginParamChanged => format!("~ {t}: {} = {}", c.param_name, g6(c.param_value)),
        Kind::PluginEnabledChanged => {
            format!(
                "~ {t}: {} {}",
                plugin_id(c),
                if c.enabled { "active" } else { "bypassed" }
            )
        }
        Kind::PatternChanged => format!("~ {t}: {} pattern edited", plugin_id(c)),
        Kind::AutomationChanged => format!("~ automation on {t}"),
    }
}
