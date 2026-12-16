// clips_feel.rs — a sequence's `feel(...)`: swing, accents, the seeded spread, the floor, and the file check (docs/feel.md).

use crate::doc_support::{doc_of, graph, lane};
use song::clips::{FEEL_DEFAULT_VEL, Grid, NoteDoc, apply_feel};
use song::files::{Accents, Feel, FeelGrid, validate_file};
use song_schema::TimeSig;

fn grid() -> Grid {
    Grid::new(TimeSig::new(4, 4).expect("4/4"), 120.0)
}

fn note(time: f64, key: u8) -> NoteDoc {
    NoteDoc {
        time,
        duration: 0.25,
        key,
        vel: FEEL_DEFAULT_VEL,
        channel: 0,
        rel: 1.0,
        repeat: None,
        skip: None,
    }
}

fn feel(text: &str) -> Feel {
    let file = format!("notes([t(0).d(1).k(60)])\nfeel({text})\n");
    let seq: song::files::Sequence = song::files::decode_sequence("sequences/s.k7x", &file).expect("a sequence");
    seq.feel.expect("a feel")
}

fn times(notes: &[NoteDoc]) -> Vec<f64> {
    notes.iter().map(|n| n.time).collect()
}

#[test]
fn swing_moves_the_second_step_of_each_pair_only() {
    let mut notes: Vec<NoteDoc> = [0.0, 0.5, 1.0, 1.5].iter().map(|t| note(*t, 60)).collect();
    apply_feel(&mut notes, &feel("swing(0.66).grid(\"1/8\")"), "s", &grid(), 0.0);
    let t = times(&notes);
    assert_eq!(t[0], 0.0);
    assert!((t[1] - 0.66).abs() < 1e-9, "{t:?}");
    assert_eq!(t[2], 1.0);
    assert!((t[3] - 1.66).abs() < 1e-9, "{t:?}");
}

#[test]
fn the_default_grid_is_the_sixteenth() {
    let mut notes = vec![note(0.25, 60), note(0.5, 60)];
    apply_feel(&mut notes, &feel("swing(0.6)"), "s", &grid(), 0.0);
    assert!((notes[0].time - 0.3).abs() < 1e-9);
    assert_eq!(notes[1].time, 0.5);
}

#[test]
fn accents_follow_the_bar() {
    let mut notes: Vec<NoteDoc> = [0.0, 1.0, 1.5, 1.75].iter().map(|t| note(*t, 60)).collect();
    let f = Feel {
        accents: Some(Accents::Strong),
        ..Feel::default()
    };
    apply_feel(&mut notes, &f, "s", &grid(), 0.0);
    let v: Vec<f64> = notes.iter().map(|n| n.vel).collect();
    let want = [0.95, 0.8, 0.725, 0.65];
    for (got, w) in v.iter().zip(want) {
        assert!((got - w).abs() < 1e-9, "{v:?}");
    }
}

#[test]
fn the_spread_stays_within_its_bounds_and_is_the_same_every_time() {
    let make = || -> Vec<NoteDoc> {
        (0..64)
            .map(|i| note(1.0 + f64::from(i) * 0.25, 36 + (i % 12) as u8))
            .collect()
    };
    let f = feel("timing(10).velocity(0.1)");
    let (mut a, mut b) = (make(), make());
    apply_feel(&mut a, &f, "s", &grid(), 0.0);
    apply_feel(&mut b, &f, "s", &grid(), 0.0);
    assert_eq!(a, b);
    // 10 ms at 120 bpm is 0.02 of a beat.
    for (n, o) in a.iter().zip(make()) {
        assert!((n.time - o.time).abs() <= 0.02 + 1e-12);
        assert!((n.vel - o.vel).abs() <= 0.1 + 1e-12);
    }
    assert!(
        a.iter().zip(make()).any(|(n, o)| n.time != o.time),
        "a spread moves something"
    );
}

#[test]
fn another_sequence_draws_another_spread() {
    let f = feel("timing(10)");
    let mut a: Vec<NoteDoc> = (0..16).map(|i| note(f64::from(i), 60)).collect();
    let mut b = a.clone();
    apply_feel(&mut a, &f, "verse", &grid(), 0.0);
    apply_feel(&mut b, &f, "chorus", &grid(), 0.0);
    assert_ne!(times(&a), times(&b));
}

#[test]
fn adding_a_note_leaves_the_others_where_they_were() {
    let f = feel("timing(10).velocity(0.1)");
    let mut a = vec![note(0.0, 60), note(1.0, 62)];
    let mut b = vec![note(0.0, 60), note(0.5, 64), note(1.0, 62)];
    apply_feel(&mut a, &f, "s", &grid(), 0.0);
    apply_feel(&mut b, &f, "s", &grid(), 0.0);
    assert_eq!(a[0], b[0]);
    assert_eq!(a[1], b[2]);
}

#[test]
fn a_note_is_never_pushed_before_the_window() {
    let mut notes = vec![note(0.0, 60), note(2.0, 60), note(1.0, 60)];
    apply_feel(&mut notes, &feel("push(-50)"), "s", &grid(), 2.0);
    assert_eq!(notes[0].time, 0.0);
    assert_eq!(notes[1].time, 2.0);
    assert!((notes[2].time - 0.9).abs() < 1e-9);
}

#[test]
fn velocities_stay_audible_and_below_full() {
    let mut notes = vec![note(0.0, 60), note(0.75, 60)];
    notes[0].vel = 1.0;
    notes[1].vel = 0.06;
    let f = Feel {
        accents: Some(Accents::Strong),
        grid: Some(FeelGrid::Eighth),
        ..Feel::default()
    };
    apply_feel(&mut notes, &f, "s", &grid(), 0.0);
    assert_eq!(notes[0].vel, 1.0);
    assert_eq!(notes[1].vel, 0.05);
}

fn compiled_notes(seq: &str) -> Vec<NoteDoc> {
    let lane_text = lane("events([{ ref: \"s\", start: \"1:1\" }])\n");
    let (g, text) = graph("gtr: [\"MIX\"]");
    let d = doc_of(&[("sequences/s.k7x", seq), ("nodes/gtr.k7x", &lane_text), (g, &text)]);
    let t = d.tracks.iter().find(|t| t.id == "gtr").expect("the lane's track");
    t.clips[0].notes.clone()
}

#[test]
fn without_a_feel_the_notes_are_sent_as_written() {
    let n = compiled_notes("notes([t(0).d(1).k(60), t(0.5).d(1).k(62).v(0.4)])\n");
    assert_eq!((n[0].time, n[0].vel), (0.0, 1.0));
    assert_eq!((n[1].time, n[1].vel), (0.5, 0.4));
}

#[test]
fn a_feel_reaches_the_compiled_clip() {
    let n = compiled_notes("notes([t(0).d(1).k(60), t(0.5).d(1).k(62).v(0.4)])\nfeel(swing(0.66).grid(\"1/8\"))\n");
    assert_eq!((n[0].time, n[0].vel), (0.0, FEEL_DEFAULT_VEL));
    assert!((n[1].time - 0.66).abs() < 1e-9);
    assert_eq!(n[1].vel, 0.4);
}

#[test]
fn the_file_check_refuses_a_feel_out_of_range() {
    for bad in [
        "swing(0.9)",
        "grid(\"1/4\")",
        "timing(80)",
        "accents(\"loud\")",
        "humanize(1)",
    ] {
        let v = validate_file("sequences/s.k7x", &format!("notes([t(0).d(1).k(60)])\nfeel({bad})\n"));
        assert!(!v.ok && !v.malformed, "{bad} was taken");
    }
}
