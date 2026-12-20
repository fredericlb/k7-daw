// lib.rs — the audio measure of a waveform sidecar, with the decoder and the encoders behind features.
// A reader would get wrong what is exact: only arithmetic IEEE 754 defines; the exp/log constants come in from the caller (docs/analysis.md).

#[cfg(feature = "encode")]
pub mod coders;
#[cfg(feature = "decode")]
pub mod decode;
#[cfg(feature = "decode")]
pub mod edit;
#[cfg(feature = "encode")]
pub mod encode;
#[cfg(feature = "encode")]
pub mod loudness;
pub mod level;
pub mod measure;
#[cfg(feature = "decode")]
pub mod opus;
#[cfg(feature = "encode")]
pub mod resample;
#[cfg(feature = "encode")]
pub mod sink;
pub mod spectrum;
pub mod trim;
#[cfg(feature = "decode")]
pub mod webm;
pub mod webm_duration;
#[cfg(feature = "encode")]
pub mod webm_write;

pub use measure::{Measure, Measured, autocorr, push_mono};
