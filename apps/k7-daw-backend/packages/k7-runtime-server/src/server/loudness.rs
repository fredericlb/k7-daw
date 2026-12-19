//! loudness.rs — the master's loudness in LUFS (ITU-R BS.1770, EBU R128) from the engine's K-weighted 100 ms blocks:
//! momentary over 400 ms, short-term over 3 s, integrated over the run with the absolute and relative gates.
//! What a reader gets wrong: the integrated value restarts whenever playback starts, so it describes the run heard.

use std::collections::{HashMap, VecDeque};

/// Blocks in a momentary window (400 ms).
const MOMENTARY: usize = 4;
/// Blocks in a short-term window (3 s).
const SHORT_TERM: usize = 30;
/// The absolute gate, in LUFS.
const ABSOLUTE_GATE: f64 = -70.0;
/// The relative gate, in LU under the absolutely gated loudness.
const RELATIVE_GATE: f64 = -10.0;

/// A mean square, K-weighted and summed over the channels, as LUFS; None for silence.
#[must_use]
pub fn lufs(power: f64) -> Option<f64> {
    (power > 0.0).then(|| -0.691 + 10.0 * power.log10())
}

fn power_of(lufs: f64) -> f64 {
    10f64.powf((lufs + 0.691) / 10.0)
}

fn mean(xs: impl Iterator<Item = f64>) -> Option<f64> {
    let (sum, n) = xs.fold((0.0, 0usize), |(s, n), x| (s + x, n + 1));
    (n > 0).then(|| sum / n as f64)
}

/// The three readings of one session's master.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Reading {
    pub momentary: Option<f64>,
    pub short_term: Option<f64>,
    pub integrated: Option<f64>,
}

/// One session's meter: the last 3 s of blocks and every 400 ms gating block of the run.
#[derive(Default)]
pub struct Meter {
    recent: VecDeque<f64>,
    gating: Vec<f64>,
    playing: bool,
    rolled: usize,
}

impl Meter {
    /// Feeds a frame's blocks; `playing` going from stopped to rolling starts a new run.
    pub fn feed(&mut self, blocks: &[f32], playing: bool) -> Reading {
        if playing && !self.playing {
            self.gating.clear();
            self.rolled = 0;
        }
        self.playing = playing;
        for &b in blocks {
            self.recent.push_back(f64::from(b.max(0.0)));
            if self.recent.len() > SHORT_TERM {
                self.recent.pop_front();
            }
            // A gating block every 100 ms, overlapping its neighbours by 75 %, made of the run's own blocks only.
            self.rolled += usize::from(playing);
            if self.rolled >= MOMENTARY {
                self.gating.push(self.window(MOMENTARY).unwrap_or(0.0));
            }
        }
        self.reading()
    }

    fn window(&self, n: usize) -> Option<f64> {
        (self.recent.len() >= n)
            .then(|| mean(self.recent.iter().rev().take(n).copied()).unwrap_or(0.0))
    }

    /// What the meter reads now.
    #[must_use]
    pub fn reading(&self) -> Reading {
        Reading {
            momentary: self.window(MOMENTARY).and_then(lufs),
            short_term: self.window(SHORT_TERM).and_then(lufs),
            integrated: integrated(&self.gating),
        }
    }
}

/// BS.1770's integrated loudness over 400 ms gating blocks, both gates applied; None when nothing passes them.
#[must_use]
pub fn integrated(blocks: &[f64]) -> Option<f64> {
    let absolute = power_of(ABSOLUTE_GATE);
    let loud = mean(blocks.iter().copied().filter(|&p| p > absolute))?;
    let relative = power_of(lufs(loud)? + RELATIVE_GATE);
    lufs(mean(
        blocks
            .iter()
            .copied()
            .filter(|&p| p > absolute && p > relative),
    )?)
}

/// Every session's meter, fed by the state frames on the message thread.
#[derive(Default)]
pub struct Meters(HashMap<String, Meter>);

impl Meters {
    /// The session's reading after these blocks; None while its engine has sent none, as one with no tap never does.
    pub fn feed(&mut self, session: &str, blocks: &[f32], playing: bool) -> Option<Reading> {
        if blocks.is_empty() && !self.0.contains_key(session) {
            return None;
        }
        Some(
            self.0
                .entry(session.to_owned())
                .or_default()
                .feed(blocks, playing),
        )
    }
}
