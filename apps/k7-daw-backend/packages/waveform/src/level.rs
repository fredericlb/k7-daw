// level.rs — a file's average level while it sounds: the mean square of its 4800-frame blocks, the silent and the faint ones left out.
// A reader would get wrong the unit: it answers a mean square, linear; the caller takes the dB (lib.rs says why).

/// Frames in a block: 100 ms at 48 kHz, close enough at any rate for an average over a song.
const BLOCK: usize = 4800;

/// A block quieter than this mean square (−60 dBFS) is silence, not level.
const SILENT: f64 = 1e-6;

/// A block more than 20 dB under the sounding average is a tail, not the part's level.
const TAIL: f64 = 0.01;

/// The mean square of every block, filled as interleaved frames come.
#[derive(Default)]
pub struct Level {
    blocks: Vec<f64>,
    sum: f64,
    samples: usize,
    frames: usize,
}

impl Level {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Takes interleaved samples at `channels` per frame; a block closes every 4800 frames.
    pub fn push(&mut self, samples: &[f32], channels: usize) {
        let ch = channels.max(1);
        for frame in samples.chunks(ch) {
            for s in frame {
                self.sum += f64::from(*s) * f64::from(*s);
            }
            self.samples += frame.len();
            self.frames += 1;
            if self.frames == BLOCK {
                self.close();
            }
        }
    }

    fn close(&mut self) {
        if self.samples > 0 {
            self.blocks.push(self.sum / self.samples as f64);
        }
        self.sum = 0.0;
        self.samples = 0;
        self.frames = 0;
    }

    /// The mean square over the sounding blocks, the partial last one counted; None when nothing sounds.
    #[must_use]
    pub fn mean_square(mut self) -> Option<f64> {
        self.close();
        let loud: Vec<f64> = self.blocks.into_iter().filter(|b| *b > SILENT).collect();
        if loud.is_empty() {
            return None;
        }
        let first = loud.iter().sum::<f64>() / loud.len() as f64;
        let kept: Vec<f64> = loud.into_iter().filter(|b| *b > first * TAIL).collect();
        Some(kept.iter().sum::<f64>() / kept.len() as f64)
    }
}

#[cfg(test)]
mod tests {
    use super::Level;

    fn sine(amp: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|i| {
                let v = amp * (i as f32 * 0.05).sin();
                [v, v]
            })
            .collect()
    }

    #[test]
    fn a_sine_reads_half_its_amplitude_squared() {
        let mut l = Level::new();
        l.push(&sine(0.5, 48_000), 2);
        let ms = l.mean_square().unwrap();
        assert!((ms - 0.125).abs() < 0.002, "{ms}");
    }

    #[test]
    fn silence_between_the_notes_does_not_lower_the_level() {
        let mut l = Level::new();
        l.push(&sine(0.5, 48_000), 2);
        l.push(&vec![0.0; 96_000 * 2], 2);
        l.push(&sine(0.5, 48_000), 2);
        let ms = l.mean_square().unwrap();
        assert!((ms - 0.125).abs() < 0.002, "{ms}");
    }

    #[test]
    fn a_faint_tail_is_left_out() {
        let mut l = Level::new();
        l.push(&sine(0.5, 48_000), 2);
        l.push(&sine(0.01, 480_000), 2);
        let ms = l.mean_square().unwrap();
        assert!((ms - 0.125).abs() < 0.002, "{ms}");
    }

    #[test]
    fn nothing_sounding_has_no_level() {
        let mut l = Level::new();
        l.push(&vec![0.0; 9600], 2);
        assert_eq!(l.mean_square(), None);
        assert_eq!(Level::new().mean_square(), None);
    }
}
