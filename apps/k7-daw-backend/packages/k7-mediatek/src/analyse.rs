//! analyse.rs — one file measured into its `{file}.cache`: the `waveform` crate decodes, sums to mono, measures and correlates; ffmpeg reads
//! what it cannot open; the onsets, the tempo's pick and the sidecar's text are `envelope.rs` and `sidecar.rs`.
//! What a reader gets wrong: a panic in the decoder is that file's error (`isolate`), never the caller's.

use std::path::Path;
use std::time::{Duration, Instant};

use waveform::{Measure, autocorr, push_mono};

use crate::decode::Engine;
use crate::envelope::{FRAMES_PER_BUCKET, Facts, bpm_lags, detect_bpm, envelope_from, followers};
use crate::ffmpeg::OnFrames;
use crate::fingerprint::file_fingerprint;
use crate::media_source::{self, BLOCK, NotOpen, isolate};
use crate::sidecar::{self, Envelope};

/// `MAX_DECODE_FRAMES`: two hours at 48 kHz, about 1.4 GB of mono floats held at once.
pub const MAX_DECODE_FRAMES: u64 = 2 * 3600 * 48_000;

/// `ANALYSE_DEADLINE_MS`: a decode past this is stuck on its file, not slow.
pub const ANALYSE_DEADLINE: Duration = Duration::from_secs(10 * 60);

/// Why a file was not measured, in the words node's would say it.
#[derive(Clone, Debug, PartialEq)]
pub enum AnalyseError {
    /// The decoder could not open the file and nothing else read it (`WasmOpenError`).
    Open(String),
    /// Anything else: an unreadable file, a failed decode, a file too long, the deadline.
    Failed(String),
}

impl AnalyseError {
    pub fn message(&self) -> &str {
        match self {
            AnalyseError::Open(m) | AnalyseError::Failed(m) => m,
        }
    }
}

/// The crate's decode: `Open` when the decoder cannot open the file, so ffmpeg may still read it; `stop` is asked
/// between blocks, each handed to `on_frames` as it is decoded.
fn decode(
    source: &Path,
    deadline: Instant,
    stop: Stop<'_>,
    on_frames: &mut OnFrames<'_>,
) -> Result<Facts, AnalyseError> {
    let mut decoder = media_source::open(source).map_err(|e| match e {
        NotOpen::Unreadable(e) => AnalyseError::Failed(e.to_string()),
        NotOpen::Refused(why) => {
            AnalyseError::Open(format!("cannot open {}: {why}", source.display()))
        }
    })?;
    let channels = decoder.channels;
    let mut block = Vec::new();
    let mut frames: u64 = 0;
    loop {
        if Instant::now() > deadline {
            return Err(deadline_error(source));
        }
        if stop() {
            return Err(aborted(source));
        }
        block.clear();
        let n = decoder.next(&mut block, BLOCK).map_err(|why| {
            AnalyseError::Failed(format!("cannot decode {}: {why}", source.display()))
        })?;
        if n == 0 {
            break;
        }
        too_long(source, frames + n as u64)?;
        frames += n as u64;
        on_frames(&block[..n * channels], channels as i32)?;
    }
    Ok(Facts {
        sample_rate: f64::from(decoder.sample_rate),
        channels: channels as f64,
        frames: frames as f64,
    })
}

/// The decoder, then ffmpeg for a file it cannot open.
fn decode_or_ffmpeg(
    source: &Path,
    deadline: Instant,
    stop: Stop<'_>,
    on_frames: &mut OnFrames<'_>,
) -> Result<Facts, AnalyseError> {
    match decode(source, deadline, stop, on_frames) {
        // Only a file that could not be OPENED goes on to ffmpeg: no frame of it was handed over yet.
        Err(AnalyseError::Open(why)) => {
            crate::ffmpeg::decode(source, deadline, &mut |samples, channels| {
                if stop() {
                    return Err(aborted(source));
                }
                on_frames(samples, channels)
            })
            .map_err(|e| match e {
                crate::ffmpeg::FfmpegError::Missing => AnalyseError::Open(why),
                crate::ffmpeg::FfmpegError::Failed(e) => e,
            })
        }
        other => other,
    }
}

/// The sidecar's envelope of a whole mono signal: the measure, the tempo's pick over its correlations, the onsets.
fn envelope_of(mono: Vec<f32>, facts: Facts, fingerprint: &str, sensitivity: f64) -> Envelope {
    let (a_low, a_high) = followers(facts.sample_rate);
    let m = Measure::run(&mono, a_low, a_high);
    drop(mono);
    let rate = facts.sample_rate / FRAMES_PER_BUCKET;
    let bpm = match bpm_lags(m.tempo.len(), rate) {
        Some((lo, hi)) => detect_bpm(&autocorr(&m.tempo, lo, hi), lo, hi, rate),
        None => 0.0,
    };
    envelope_from(&m, facts, fingerprint, sensitivity, bpm)
}

/// `DeadlineError`: the pool's words for a decode it killed.
fn deadline_error(source: &Path) -> AnalyseError {
    AnalyseError::Failed(format!(
        "analysing {} took longer than {} s",
        source.display(),
        ANALYSE_DEADLINE.as_secs()
    ))
}

/// `TooLongError`, counted on the frames as they arrive: no header is trusted with the length.
pub(crate) fn too_long(source: &Path, frames: u64) -> Result<(), AnalyseError> {
    if frames > MAX_DECODE_FRAMES {
        return Err(AnalyseError::Failed(format!(
            "{} is too long to analyse: {frames} frames, past the {MAX_DECODE_FRAMES} one decode may hold",
            source.display()
        )));
    }
    Ok(())
}

/// `analyseFile(source, sensitivity, { engineBin: null })`: measured, its sidecar written beside it.
pub fn analyse_file(source: &Path, sensitivity: f64) -> Result<Envelope, AnalyseError> {
    analyse_file_with(source, sensitivity, None, &|| false)
}

/// What a caller says between decoded blocks: true stops the decode (`signal` aborted).
pub type Stop<'a> = &'a dyn Fn() -> bool;

/// A decode a caller stopped, in the words `pump` says it.
pub(crate) fn aborted(source: &Path) -> AnalyseError {
    AnalyseError::Failed(format!("decoding {} was aborted", source.display()))
}

/// `analyseFile(source, sensitivity, { engineBin, signal })`: the engine's `--decode` when one is named, else the
/// decoder then ffmpeg; measured, its sidecar written beside it.
pub fn analyse_file_with(
    source: &Path,
    sensitivity: f64,
    engine: Option<&Path>,
    stop: Stop<'_>,
) -> Result<Envelope, AnalyseError> {
    let run = engine.map(|bin| Engine { bin, env: None });
    let env = measure_file_with(source, sensitivity, run.as_ref(), stop)?;
    sidecar::write_atomic(source, &env).map_err(|e| AnalyseError::Failed(e.to_string()))?;
    Ok(env)
}

/// `analyse_file_with` up to the sidecar: the envelope measured, nothing written, for a caller that orders what follows (2414).
pub fn measure_file_with(
    source: &Path,
    sensitivity: f64,
    engine: Option<&Engine<'_>>,
    stop: Stop<'_>,
) -> Result<Envelope, AnalyseError> {
    let deadline = Instant::now() + ANALYSE_DEADLINE;
    let fingerprint = file_fingerprint(source).map_err(|e| AnalyseError::Failed(e.to_string()))?;
    isolate(source, AnalyseError::Failed, || {
        let mut mono = Vec::new();
        let mut push = |samples: &[f32], channels: i32| -> Result<(), AnalyseError> {
            if stop() {
                return Err(aborted(source));
            }
            push_mono(&mut mono, samples, channels.max(0) as usize);
            Ok(())
        };
        let facts = match engine {
            Some(run) => crate::decode::engine_in(run, source, deadline, stop, &mut push)?,
            None => decode_or_ffmpeg(source, deadline, stop, &mut push)?,
        };
        Ok(envelope_of(mono, facts, &fingerprint, sensitivity))
    })
}

/// `decodeFrames(source, onFrames, { engineBin: null })`: every channel at the file's own rate, through the decoder,
/// then ffmpeg for a file it cannot open; `Open` when neither reads it.
pub fn decode_frames(
    source: &Path,
    stop: Stop<'_>,
    on_frames: &mut OnFrames<'_>,
) -> Result<Facts, AnalyseError> {
    let deadline = Instant::now() + ANALYSE_DEADLINE;
    isolate(source, AnalyseError::Failed, || {
        decode_or_ffmpeg(source, deadline, stop, on_frames)
    })
}
