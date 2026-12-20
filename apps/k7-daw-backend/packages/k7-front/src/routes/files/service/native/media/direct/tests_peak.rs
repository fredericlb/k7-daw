// tests_peak.rs — `media.peak` on a real file: the loudest sample and the sounding average the gain stage reads.
// A reader would get wrong the file: a 16-bit WAV written here by hand, decoded by the page's own decoder (no engine).

use serde_json::json;

/// One second of a stereo 48 kHz sine at `amp`, then one second of silence, as 16-bit PCM.
fn sine_then_silence(amp: f64) -> Vec<u8> {
    let frames = 96_000u32;
    let data = frames * 4;
    let mut b = Vec::new();
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + data).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&2u16.to_le_bytes());
    b.extend_from_slice(&48_000u32.to_le_bytes());
    b.extend_from_slice(&(48_000u32 * 4).to_le_bytes());
    b.extend_from_slice(&4u16.to_le_bytes());
    b.extend_from_slice(&16u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data.to_le_bytes());
    for i in 0..frames {
        let v = if i < 48_000 {
            amp * (f64::from(i) * std::f64::consts::TAU * 441.0 / 48_000.0).sin()
        } else {
            0.0
        };
        let s = (v * 32767.0).round() as i16;
        b.extend_from_slice(&s.to_le_bytes());
        b.extend_from_slice(&s.to_le_bytes());
    }
    b
}

#[test]
fn a_peak_answers_the_loudest_sample_and_the_average_while_it_sounds() {
    let dir = std::env::temp_dir().join(format!("k7-peak-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("sine.wav");
    std::fs::write(&file, sine_then_silence(0.5)).unwrap();
    let v = super::run(
        "media.peak",
        &json!({ "source": file.display().to_string() }),
        &|| false,
    );
    std::fs::remove_dir_all(&dir).ok();
    let peak = v["facts"]["peak"].as_f64().unwrap_or_else(|| panic!("{v}"));
    let rms = v["facts"]["rms"].as_f64().unwrap_or_else(|| panic!("{v}"));
    assert!((peak - 0.5).abs() < 0.001, "{peak}");
    assert!(
        (rms - 0.5 / 2f64.sqrt()).abs() < 0.005,
        "the silence is left out: {rms}"
    );
}
