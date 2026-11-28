// loudness.rs — EBU R128 over interleaved blocks: integrated loudness and true peak, for a clip brought to a loudness.
// A reader would get wrong the silence: its integrated loudness is negative infinity, never a number to correct.

use ebur128::{EbuR128, Mode};

pub struct Meter(EbuR128);

impl Meter {
    pub fn new(rate: u32, channels: usize) -> Result<Self, String> {
        EbuR128::new(channels.max(1) as u32, rate, Mode::I | Mode::TRUE_PEAK)
            .map(Meter)
            .map_err(|e| format!("cannot measure loudness: {e}"))
    }

    /// Measures a block of interleaved frames at the meter's channel count.
    pub fn push(&mut self, frames: &[f32]) -> Result<(), String> {
        self.0.add_frames_f32(frames).map_err(|e| e.to_string())
    }

    /// The integrated loudness in LUFS; negative infinity for silence.
    #[must_use]
    pub fn integrated(&self) -> f64 {
        self.0.loudness_global().unwrap_or(f64::NEG_INFINITY)
    }

    /// The loudest true peak over every channel, in dBTP.
    #[must_use]
    pub fn true_peak(&self) -> f64 {
        let peak = (0..self.0.channels())
            .filter_map(|c| self.0.true_peak(c).ok())
            .fold(0.0, f64::max);
        20.0 * peak.log10()
    }
}
