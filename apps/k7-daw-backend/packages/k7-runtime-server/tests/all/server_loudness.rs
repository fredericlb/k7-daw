//! server_loudness.rs — the master's LUFS from the engine's 100 ms blocks: the windows, both gates, the run's restart.

use k7_runtime_server::server::loudness::{Meter, Meters, integrated, lufs};

fn power(lufs: f64) -> f32 {
    10f64.powf((lufs + 0.691) / 10.0) as f32
}

fn near(a: Option<f64>, b: f64) -> bool {
    a.is_some_and(|a| (a - b).abs() < 1e-3)
}

#[test]
fn a_steady_level_reads_the_same_in_every_window() {
    let mut m = Meter::default();
    let r = m.feed(&[power(-18.0); 3], true);
    assert_eq!(r.momentary, None, "400 ms are not there yet");
    let r = m.feed(&[power(-18.0); 27], true);
    assert!(
        near(r.momentary, -18.0) && near(r.short_term, -18.0) && near(r.integrated, -18.0),
        "{r:?}"
    );
}

#[test]
fn silence_reads_nothing_and_is_gated_out_of_the_run() {
    let mut m = Meter::default();
    assert_eq!(m.feed(&[0.0; 40], true).momentary, None);
    let r = m.feed(&[power(-14.0); 40], true);
    let run = r.integrated.expect("a reading");
    assert!(
        run > -14.6 && run <= -14.0,
        "ungated, the silent half would read about -17: {run}"
    );
}

#[test]
fn a_passage_far_under_the_run_is_gated_relatively() {
    let mut blocks = vec![f64::from(power(-10.0)); 100];
    blocks.extend(vec![f64::from(power(-40.0)); 100]);
    assert!(near(integrated(&blocks), -10.0));
    let mut close = vec![f64::from(power(-10.0)); 100];
    close.extend(vec![f64::from(power(-15.0)); 100]);
    let mixed = integrated(&close).expect("a reading");
    assert!(mixed < -10.0 && mixed > -15.0, "{mixed}");
}

#[test]
fn starting_playback_starts_a_new_run_and_stopped_blocks_are_not_in_it() {
    let mut m = Meter::default();
    m.feed(&[power(-6.0); 40], true);
    m.feed(&[power(-30.0); 40], false);
    let r = m.feed(&[power(-20.0); 40], true);
    assert!(near(r.integrated, -20.0), "{r:?}");
    assert_eq!(lufs(0.0), None);
}

#[test]
fn a_session_whose_engine_sends_no_blocks_has_no_reading() {
    let mut all = Meters::default();
    assert_eq!(all.feed("a", &[], true), None);
    assert!(all.feed("a", &[power(-20.0)], true).is_some());
    assert!(
        all.feed("a", &[], true).is_some(),
        "once fed, the meter keeps reading"
    );
}
