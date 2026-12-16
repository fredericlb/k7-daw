// clips/feel.rs — a sequence's `feel(...)` played onto its notes: swing, metric accents, then a seeded spread of timing and velocity.
// A reader would get wrong that the spread is random: it is a hash of the sequence and the note, the same on every compile (docs/feel.md).

use super::Grid;
use super::doc::NoteDoc;
use crate::files::Feel;

/// The velocity a note written without one plays at under a feel, so accents and spread have room above it.
pub const FEEL_DEFAULT_VEL: f64 = 0.8;
/// The quietest a feel takes a note to, so a spread never silences one.
const MIN_VEL: f64 = 0.05;

/// FNV-1a over `bytes`, continuing from `h`.
fn fnv(mut h: u64, bytes: &[u8]) -> u64 {
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h
}

/// SplitMix64: the next state and a number in [0, 1).
fn next(state: &mut u64) -> f64 {
    *state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^= z >> 31;
    (z >> 11) as f64 / (1u64 << 53) as f64
}

/// A triangular draw in [-1, 1]: small offsets often, the extremes rarely, as a player's are.
fn tri(state: &mut u64) -> f64 {
    next(state) + next(state) - 1.0
}

/// Whether `t` sits on a multiple of `step`, within a tenth of it.
fn on(t: f64, step: f64) -> bool {
    let r = t.rem_euclid(step);
    r < step * 0.1 || step - r < step * 0.1
}

/// The velocity the metric position of `t` adds: the downbeat up, the beat level, the steps between down.
fn accent(t: f64, g: &Grid, amount: f64) -> f64 {
    if on(t, g.bar()) {
        amount
    } else if on(t, g.sig.beat()) {
        0.0
    } else if on(t, 0.5) {
        -amount / 2.0
    } else {
        -amount
    }
}

/// Where swing moves `t`: a note on the second step of a pair lands at `swing` of the pair, the rest stay.
fn swung(t: f64, step: f64, swing: f64) -> f64 {
    let pair = 2.0 * step;
    let k = (t / pair + 0.05).floor();
    let frac = t - k * pair;
    if (frac - step).abs() < step * 0.1 {
        k * pair + pair * swing + (frac - step)
    } else {
        t
    }
}

/// Plays `feel` onto `notes`, seeded by `seed`; a note at or after `floor` is never moved before it.
pub fn apply_feel(notes: &mut [NoteDoc], feel: &Feel, seed: &str, g: &Grid, floor: f64) {
    let step = feel.grid.unwrap_or_default().step();
    let swing = feel.swing.map_or(0.5, |s| s.0);
    let beats_per_ms = g.tempo / 60_000.0;
    let timing = feel.timing.map_or(0.0, |t| t.0) * beats_per_ms;
    let push = feel.push.map_or(0.0, |p| p.0) * beats_per_ms;
    let spread = feel.velocity.map_or(0.0, |v| v.0);
    let amount = feel.accents.unwrap_or_default().amount();
    let base = fnv(0xcbf2_9ce4_8422_2325, seed.as_bytes());
    for n in notes.iter_mut() {
        // A note's draw hangs on what it IS, so adding a note elsewhere leaves this one where it was.
        let mut state = fnv(fnv(base, &n.time.to_bits().to_le_bytes()), &[n.key]);
        let t0 = n.time;
        let t = swung(t0, step, swing) + push + timing * tri(&mut state);
        let lowest = if t0 >= floor { floor } else { 0.0 };
        n.time = t.max(lowest);
        let v = n.vel + accent(t0, g, amount) + spread * tri(&mut state);
        n.vel = v.clamp(MIN_VEL, 1.0);
    }
}
