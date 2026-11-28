# Measuring an audio file

A `{file}.cache` sidecar carries a peak/RMS envelope, three colour bands, onsets and a tempo. `k7-mediatek`
writes it; it also measures a file's true peak. Both start from the same decode.

The `waveform` crate holds the per-sample arithmetic, the decoder and the encoders. `k7-mediatek` links it
natively (the backend, desktop and phones), the supervisor links its decoder and resampler, and the page's
`k7-wasm` module takes its trim window, spectrum and WebM duration patch with no decoder.

## One producer, three decoders

The arithmetic lives here once. What varies is where the samples come from:

| decoder | when | why |
|---|---|---|
| the engine's `--decode` | an engine is named | it opens any format JUCE reads, it is already installed, and a musician's machine has no ffmpeg to rely on |
| the crate's own | no engine | one path on every host, a phone included, whose engine is a library rather than a binary to spawn |
| ffmpeg | a file the crate cannot OPEN (HE-AAC, an AVI, a camera's MPEG-TS), where ffmpeg is installed | only an open failure goes on to ffmpeg: once frames were handed over, a retry would hand them twice |

When ffmpeg is missing too, the decoder's reason is the one reported. All three hand over interleaved
float32 frames at the file's own rate, every channel, and nothing downstream knows which ran. On wav and
flac they produce identical sidecars. On mp3 they do not: ffmpeg trims the encoder delay and JUCE does not,
so the engine's decode is longer by it (1105 samples, 25 ms, on a measured file,
`apps/k7-daw-backend/packages/k7-supervisor/docs/stemSplit.md`) and its onsets sit that much later. The
fingerprint cannot tell the two apart, so a sidecar from either is read as fresh by the other.

`--decode` prints one JSON line (`{"sampleRate":…,"channels":…,"frames":…}`), then the frames as interleaved
float32, little-endian. The header travels in the stream because there is no ffprobe to ask beforehand. Its
`frames` is not trusted for geometry: frames are counted as they arrive.

## The decoder

It is [symphonia](https://github.com/pdeljanov/Symphonia) 0.6 for the containers and every codec but one, and
[opus-rs](https://github.com/restsend/opus-rs) for Opus, which symphonia does not decode. Pure Rust rather
than a platform codec: one path on every host, testable on a dev machine against ffmpeg. opus-rs because it
is both close to libopus and fast.

- **Formats:** wav, aiff, flac, mp3, ogg vorbis, ogg opus, AAC-LC and ALAC in mp4/m4a, and webm or mkv
  carrying Opus or Vorbis. A camera's mp4 or .mov and a browser's webm recording are read for the sound
  beside the picture. **Not** HE-AAC or multichannel Opus: those fail with "unsupported", which marks the
  file rather than stopping a sweep.
- **It matches ffmpeg's length, frame for frame.** Every codec here primes or pads, and ffmpeg trims both, so
  the decoder does too; a sidecar's buckets are arithmetic on the length, and a few hundred extra frames at
  the end move onsets. mp3 is trimmed by symphonia's gapless decoding. AAC's priming is stated only in the
  mp4 edit list, which symphonia reads but does not apply, so `src/edit.rs` reads it. Opus's pre-skip comes
  from the ogg page or the OpusHead (`src/opus.rs`), and its end padding from the ogg page or, in webm, from
  the last block group's `DiscardPadding`, which symphonia ignores (`src/webm.rs`).

## An upload is untrusted

The file service decodes bytes a user uploaded, in its own process.

| choice | why |
|---|---|
| every decode, measure and encode runs under `catch_unwind` (`k7-mediatek/src/media_source.rs`), a panic answered as that file's failure | a decoder bug on a crafted file must cost one file, not the thread's request or the account's queue |
| the deadline and the caller's stop are asked between blocks of 65,536 frames | a thread cannot be killed; a decode stuck inside one block is not interrupted |
| the frames are capped, and counted as they arrive | an allocation failure or a stack overflow ends the process, which no handler answers, so no header is trusted with a length |
| the build keeps `panic = "unwind"` | with `abort`, the guard above does nothing |

## The mono sum is the first two channels averaged

The sidecar is built from one mono signal: the first one or two channels averaged, every channel past the
second ignored. Never ffmpeg's `-ac 1`, which applies a downmix matrix that weights a centre channel. And no
`-ar`: resampling would move every onset off the position the file has.

## Frames come from the decode, not from a header

A bucket boundary is arithmetic on the total frame count, and a container rounds the duration it states. The
mono signal is therefore accumulated and measured after, which costs one float per frame (about 57 MB for
five minutes) and keeps the geometry exact. It is also why the file service decodes only a few files at once.

The reduction cannot be done chunk by chunk without changing every sidecar: a bucket's width is
`frames / MAX_BUCKETS` past the short files, so a boundary is unknown until the last frame arrived, and
summaries of fixed blocks merged afterwards would cut the buckets elsewhere, a new `CACHE_VERSION`.

A decode for the envelope is **capped** at `MAX_DECODE_FRAMES`, two hours at 48 kHz, about 1.4 GB. The cap is
in frames because frames are what is held. The true peak and the extraction stream what they read, hold
nothing, and are not capped.

## ffmpeg opens files, not URLs

Every ffmpeg and ffprobe here runs with `-protocol_whitelist file,pipe`, before `-i`. A playlist or a crafted
container can name another resource, and the decoder of an uploaded file must never be the thing that fetches
one. The rule is the whole repo's.

## The version is a gate

`CACHE_VERSION` is REQUIRED on read: an older sidecar has a matching fingerprint and would otherwise read as
fresh for ever, missing whatever the bump added. v2 added `transients` and `sensitivity`, v3 `bpm`, v4 the
three band envelopes. A change to a constant of the measure changes what a sidecar says, so it bumps the
version too.

The fingerprint (FNV-1a/64 over the size, then the first and last 64 KB) is what every reader checks to
decide whether a sidecar still describes the bytes beside it. It reads at most 128 KB whatever the file's
length, and it depends on content, not mtime, so a sidecar that travels with its file stays valid. Changing it
marks every sidecar on every disk stale at once.

## The bytes are the same on every host

| what | how it is held |
|---|---|
| the measure and the autocorrelation use only what IEEE 754 defines exactly, every value rounded to `f32` where it is stored | the compiler fuses no multiply-add, so an Intel host and an ARM one agree bit for bit |
| the followers' coefficients and the tempo's prior use V8's `exp` and `log2` (`k7_js::math`), never the platform's libm | a libm differs by a unit in the last place between systems |
| numbers are spelled as `toFixed` spells them (`sidecar.rs`) | Rust's `{:.4}` rounds an exact tie to even, and a peak of exactly 1/32 is such a tie |
| PCM, FLAC and ALAC decode exactly; a lossy codec's tables come from the platform's libm and its transforms from the platform's SIMD | those sidecars can differ in a last digit between hosts, which the fingerprint cannot tell, as with the engine |

`k7-mediatek/tests/analysis.rs` holds the sidecars to committed vectors (`fixtures/analysis-vectors.json`).

## Three bands, for colour

The envelope is also split into low, mid and high peaks in the same bucket space, so a consumer indexes all
four arrays the same way. The corners are 200 Hz and 4 kHz: 200 keeps kick and bass on one side, 4 k puts
cymbals and the top of a hi-hat on the other, and what is left in the middle is where voices and snares live.

A drawing does not need steep filters: it needs the three to be COMPLEMENTARY, which two one-pole followers
are by construction. `low + mid + high` sums back to the signal exactly, so a column's colour cannot invent
energy the audio does not have. Their state is carried across decode blocks, or each band would restart at
every one. Peaks and not RMS per band, as the main envelope: a kick is an attack, and averaging it over a
bucket loses the thing being drawn.

## The tempo, and the prior that makes it usable

The tempo is autocorrelation over a **second** envelope, at a fixed hop and therefore a fixed rate, built in
the same pass. The stored envelope is capped at 8192 buckets so a long file coarsens: right for drawing,
useless for finding a beat, since a five-minute track lands at about 27 Hz and a beat would be a dozen samples
wide. The fixed one stays at `sampleRate / 256` whatever the length, about 187 Hz at 48 kHz. It is a
half-wave-rectified first difference, because a beat is where energy RISES; the raw envelope would correlate a
sustained note with itself and report its length as the tempo.

Correlation is weighted by a Gaussian in log2-tempo centred on 120 bpm, sigma one octave (Ellis's weighting).
**A PRIOR, not a fold**, and the difference is measured:

- Hard-folding into a "tempo people tap" window (80 to 160) reports **174 as 87** and **75 as 150**.
- With no weighting at all, raw autocorrelation reports **140 as 70**: for a periodic signal the double lag
  correlates about as well, since every second beat lands on it.
- The prior settles that by preference rather than by decree, so a tempo far from 120 can still win if the
  audio insists.

What it does NOT fix is the far end: 174 still reads 87, because one octave out the prior favours 87 and
nothing in an autocorrelation can tell a genre apart. The number is a STARTING POINT the person edits in
`song.yaml`.

The winning lag is parabolically interpolated: at 187 Hz a whole-sample lag is about 1 bpm at 120, and a tempo
reading 119 when it is 120 drifts every grid derived from it. `0` means none was found (silence, one sustained
note, free time) and is never a guess.

## Onsets, once per file

`sensitivity` is the onset threshold in standard deviations above the mean envelope jump; omitted, it is **2**.
It is written into the sidecar beside the onsets it produced, so the setting is per source and survives until
something asks for a different one. Onsets are stored in FILE SECONDS and detected once, at the file's own
envelope resolution, not per clip region, which would make the same audio disagree with itself at two zooms.

## The true peak is its own measurement

A COLD module's `Peak` is set from the loudest sample on ANY channel
(`apps/k7-daw-wasm/verbs/docs/verbs/peakPass.md`). The sidecar cannot answer it: its envelope is the mono sum,
so a peak living on one channel of a pair reads 6 dB low there, and two channels in anti-phase read as
**silence**. It is also stored at four decimals. The measure keeps a running max and holds one block whatever
the file's length. Silence reports the floor the `Peak` parameter declares rather than negative infinity. A
float file over full scale is reported as measured.

## A video's sound, written out, and here the engine comes last

The extraction writes a file's first audio stream to a 32-bit float WAV at its own rate and channel count, for
the engine to play a shot's sound from (`apps/k7-daw-wasm/song/docs/videoSound.md`). It asks the engine LAST,
because what it reads is video: the engine opens a container only through the platform's decoder, which reads
no WebM on any platform and nothing at all on Linux. A file with no audio stream answers nothing rather than
failing: a silent film is not a fault. The WAV is written to a part file and renamed when the decode finished,
so an interrupted extraction leaves nothing a compile would take for a sound.
