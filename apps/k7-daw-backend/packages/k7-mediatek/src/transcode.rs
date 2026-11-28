//! transcode.rs — files decoded, joined and encoded by the `waveform` crate to Opus, FLAC or WAV: a cut seeks with
//! pre-roll, a loudness is measured first, and the output is written to a part file and renamed over its destination.
//! What a reader gets wrong: a thread cannot be killed, so the caller's `stop` is asked between blocks.

use std::fs::File;
use std::path::{Path, PathBuf};

use k7_js::number::math_round;
use waveform::decode::Decoder;
use waveform::encode::{Output, Pipeline};
use waveform::loudness::Meter;

use crate::media_source::{self, BLOCK, NotOpen, isolate};

/// How far before a cut's start a seek lands: Opus needs 80 ms of pre-roll, and a seek may fall short.
const PRE_ROLL: f64 = 0.25;

/// transcode.ts's `Target`: Opus in WebM at 48 kHz, FLAC at the first source's rate, or 16-bit WAV at `rate`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Target {
    Opus { bitrate: u32, channels: i32 },
    Flac { bits: u32 },
    Wav { rate: f64, channels: i32 },
}

impl Target {
    /// What the encoder writes, and the channels asked of it (0 keeps the source's).
    fn output(&self) -> (Output, usize) {
        let kept = |c: i32| c.max(0) as usize;
        match *self {
            Target::Opus { bitrate, channels } => (
                Output::Opus {
                    bitrate: bitrate as i32,
                },
                kept(channels),
            ),
            Target::Flac { bits } => (
                Output::Flac {
                    bits: bits as usize,
                },
                0,
            ),
            Target::Wav { rate, channels } => (Output::Wav16 { rate: rate as u32 }, kept(channels)),
        }
    }
}

/// A file, or `duration` seconds of it from `start`.
pub struct Piece {
    pub source: PathBuf,
    pub start: Option<f64>,
    pub duration: Option<f64>,
}

impl Piece {
    /// The whole file.
    pub fn whole(source: PathBuf) -> Piece {
        Piece {
            source,
            start: None,
            duration: None,
        }
    }
}

/// EBU R128's integrated loudness to bring one piece to, under a true-peak ceiling in dBTP.
pub struct Loudness {
    pub lufs: f64,
    pub true_peak: f64,
}

/// What a transcode wrote: its frames, and the gain it applied in dB (0 unless a loudness was asked).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transcoded {
    pub frames: f64,
    pub gain_db: f64,
}

/// What the caller says between blocks: `Some(why)` stops the transcode with that error.
pub type Stop<'a> = &'a dyn Fn(&Path) -> Option<String>;

/// `open`: `source` in a decoder, `refused` set when it is not a format the decoder reads.
fn open(source: &Path, refused: &mut bool) -> Result<Decoder, String> {
    media_source::open(source).map_err(|e| match e {
        NotOpen::Unreadable(e) => format!("cannot open {}: {e}", source.display()),
        NotOpen::Refused(why) => {
            *refused = true;
            format!("cannot open {}: {why}", source.display())
        }
    })
}

/// `eachRange`: every decoded block of `piece` in its range, its frames in that range handed to `push`, whose refusal
/// is said as `${what} ${source}: ${why}`.
fn each_range(
    decoder: &mut Decoder,
    piece: &Piece,
    stop: Stop<'_>,
    what: &str,
    refused: &mut bool,
    push: &mut dyn FnMut(&[f32]) -> Result<(), String>,
) -> Result<(), String> {
    let source = piece.source.as_path();
    let rate = f64::from(decoder.sample_rate);
    let start = math_round(piece.start.unwrap_or(0.0) * rate);
    let end = piece
        .duration
        .map_or(f64::INFINITY, |d| start + math_round(d * rate));
    let mut pos = 0.0;
    if start > PRE_ROLL * rate {
        match decoder.seek(start / rate - PRE_ROLL) {
            Ok(at) if at >= 0.0 => pos = math_round(at * rate),
            // A file that cannot seek is decoded from its start, which is slower and as exact.
            _ => *decoder = open(source, refused)?,
        }
    }
    let channels = decoder.channels;
    let mut block = Vec::new();
    while pos < end {
        if let Some(why) = stop(source) {
            return Err(why);
        }
        block.clear();
        let n = decoder
            .next(&mut block, BLOCK)
            .map_err(|why| format!("cannot decode {}: {why}", source.display()))?;
        if n == 0 {
            break;
        }
        let from = (start - pos).max(0.0);
        let to = (n as f64).min(end - pos);
        if to > from {
            let (from, to) = (from as usize * channels, to as usize * channels);
            push(&block[from..to]).map_err(|why| format!("{what} {}: {why}", source.display()))?;
        }
        pos += n as f64;
    }
    Ok(())
}

/// `gainFor`: the gain in dB that brings `piece` to `target`, never past its true-peak ceiling.
fn gain_for(
    piece: &Piece,
    target: &Loudness,
    stop: Stop<'_>,
    refused: &mut bool,
) -> Result<f64, String> {
    let mut decoder = open(&piece.source, refused)?;
    let mut meter = Meter::new(decoder.sample_rate, decoder.channels)
        .map_err(|why| format!("cannot measure {}: {why}", piece.source.display()))?;
    each_range(
        &mut decoder,
        piece,
        stop,
        "cannot measure",
        refused,
        &mut |frames| meter.push(frames),
    )?;
    let (lufs, peak) = (meter.integrated(), meter.true_peak());
    // Silence has no loudness to correct.
    if !lufs.is_finite() {
        return Ok(0.0);
    }
    let gain = target.lufs - lufs;
    Ok(if peak.is_finite() {
        gain.min(target.true_peak - peak)
    } else {
        gain
    })
}

/// The encode itself into `output`, closed when this returns; the frames written and their rate.
#[allow(clippy::too_many_arguments)]
fn encode(
    pieces: &[Piece],
    output: File,
    dest: &Path,
    target: &Target,
    gain: f32,
    stop: Stop<'_>,
    refused: &mut bool,
) -> Result<(f64, f64), String> {
    let mut output = Some(output);
    let mut pipe: Option<Pipeline> = None;
    let mut first_rate = 0;
    for piece in pieces {
        let mut decoder = open(&piece.source, refused)?;
        let (rate, channels) = (decoder.sample_rate, decoder.channels.max(1));
        let encoder = match (&mut pipe, output.take()) {
            (Some(p), _) => {
                p.reformat(rate, channels)
                    .map_err(|why| format!("cannot join {}: {why}", piece.source.display()))?;
                p
            }
            (None, Some(file)) => {
                first_rate = rate;
                let (kind, want) = target.output();
                let opened = Pipeline::new(file, kind, rate, channels, want)
                    .map_err(|why| format!("cannot encode {}: {why}", piece.source.display()))?;
                pipe.insert(opened)
            }
            (None, None) => return Err("no output open".into()),
        };
        each_range(
            &mut decoder,
            piece,
            stop,
            "cannot encode",
            refused,
            &mut |frames| encoder.push(frames, gain),
        )?;
    }
    let frames = pipe
        .ok_or("no output open")?
        .finish()
        .map_err(|why| format!("cannot finish {}: {why}", dest.display()))?;
    let rate = match *target {
        Target::Opus { .. } => 48_000.0,
        Target::Wav { rate, .. } => rate,
        Target::Flac { .. } => f64::from(first_rate),
    };
    Ok((frames as f64, rate))
}

/// `partFor`: a dot-name beside `dest`, so no walk of its folder counts the file before it is finished.
pub fn part_for(dest: &Path) -> PathBuf {
    let mut r = [0u8; 16];
    let _ = getrandom::fill(&mut r);
    // A v4 UUID, as `randomUUID` draws it.
    r[6] = (r[6] & 0x0f) | 0x40;
    r[8] = (r[8] & 0x3f) | 0x80;
    let hex: String = r.iter().map(|b| format!("{b:02x}")).collect();
    let uuid = format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    );
    let name = dest
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    dest.with_file_name(format!(".{name}.{uuid}.part"))
}

/// Why a transcode failed; `open` when a source could not be opened, so ffmpeg may still read it (`WasmOpenError`).
#[derive(Debug, Clone, PartialEq)]
pub struct TranscodeError {
    pub message: String,
    pub open: bool,
}

/// `transcode(pieces, dest, target, { loudness, part })`: `pieces` decoded in order, joined, into `dest`; what was
/// written, and its rate.
pub fn transcode_to(
    pieces: &[Piece],
    dest: &Path,
    target: &Target,
    loudness: Option<&Loudness>,
    stop: Stop<'_>,
    part: Option<&Path>,
) -> Result<(Transcoded, f64), TranscodeError> {
    let plain = |message: String| TranscodeError {
        message,
        open: false,
    };
    if pieces.is_empty() {
        return Err(plain("nothing to transcode".into()));
    }
    if loudness.is_some() && pieces.len() > 1 {
        return Err(plain(
            "a loudness is brought to one piece, not to a join".into(),
        ));
    }
    let tmp = part.map_or_else(|| part_for(dest), Path::to_path_buf);
    let mut refused = false;
    let out = isolate(
        dest,
        |message| message,
        || {
            // Measuring decodes the piece once more, which a loudness asks for and nothing else does.
            let gain_db = match loudness {
                Some(l) => gain_for(&pieces[0], l, stop, &mut refused)?,
                None => 0.0,
            };
            // `10 ** (gainDb / 20)` as the f32 the encoder takes.
            let gain = 10f64.powf(gain_db / 20.0) as f32;
            let output =
                File::create(&tmp).map_err(|e| format!("cannot write {}: {e}", tmp.display()))?;
            let (frames, rate) = encode(pieces, output, dest, target, gain, stop, &mut refused)?;
            std::fs::rename(&tmp, dest)
                .map_err(|e| format!("cannot write {}: {e}", dest.display()))?;
            Ok((Transcoded { frames, gain_db }, rate))
        },
    );
    let _ = std::fs::remove_file(&tmp);
    out.map_err(|message: String| TranscodeError {
        open: refused,
        message,
    })
}
