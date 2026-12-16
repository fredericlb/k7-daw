// files/feel.rs — a sequence's `feel(...)`: the swing, the timing and the velocity the compile plays its notes with.
// A reader would get wrong that this changes the file's notes: it changes only what the engine is sent (docs/feel.md).

use super::scalar::checked_num;
use serde::de::{self, Deserializer};
use serde::{Deserialize, Serialize};

checked_num!(
    Swing(f64),
    |v| (0.5..=0.75).contains(v),
    "expected a swing from 0.5 (straight) to 0.75"
);
checked_num!(
    TimingMs(f64),
    |v| (0.0..=50.0).contains(v),
    "expected a timing spread from 0 to 50 ms"
);
checked_num!(
    PushMs(f64),
    |v| (-50.0..=50.0).contains(v),
    "expected a push from -50 to 50 ms"
);
checked_num!(
    VelSpread(f64),
    |v| (0.0..=0.5).contains(v),
    "expected a velocity spread from 0 to 0.5"
);

/// The step the swing delays every second one of.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum FeelGrid {
    #[serde(rename = "1/8")]
    Eighth,
    #[default]
    #[serde(rename = "1/16")]
    Sixteenth,
}

impl FeelGrid {
    /// One step, in beats (a quarter note is one).
    #[must_use]
    pub fn step(self) -> f64 {
        match self {
            FeelGrid::Eighth => 0.5,
            FeelGrid::Sixteenth => 0.25,
        }
    }
}

/// How hard the metric accents are: the bar's downbeat louder, the steps between the beats softer.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Accents {
    #[default]
    None,
    Light,
    Strong,
}

impl Accents {
    /// The velocity the downbeat gains, and the offbeat steps lose in part.
    #[must_use]
    pub fn amount(self) -> f64 {
        match self {
            Accents::None => 0.0,
            Accents::Light => 0.08,
            Accents::Strong => 0.15,
        }
    }
}

/// `feel(swing(0.58).grid("1/16").timing(8).push(0).velocity(0.12).accents("light"))`; every key optional.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Feel {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub swing: Option<Swing>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grid: Option<FeelGrid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timing: Option<TimingMs>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub push: Option<PushMs>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub velocity: Option<VelSpread>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accents: Option<Accents>,
}
