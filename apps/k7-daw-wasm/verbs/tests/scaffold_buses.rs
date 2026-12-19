// scaffold_buses.rs — a new project's shared reverbs: a plate and a hall the lanes send to, and what they play on an older library.
// A reader would get wrong the old library: the engine named is not there, so the default reverb plays with none of Dragonfly's settings.

mod support;

// A bus track is keyed by its first node, whose id the scaffold mints eighth for the plate and ninth for the hall.
const PLATE: &str = "id-8";
const HALL: &str = "id-9";
/// The reverb the buses play, and the modules of the lanes' strips, without which the project does not compile.
const LANE_MODULES: [&str; 5] = [
    "modules/instruments/synth/surge-xt",
    "modules/audio/reverb",
    "modules/audio/eq",
    "modules/audio/compressor",
    "modules/audio/channel-saturator",
];

use song::doc::{PluginDoc, ProjectDoc};
use support::{HOME, Project};

fn bus(d: &ProjectDoc, id: &str) -> PluginDoc {
    let t = d
        .tracks
        .iter()
        .find(|t| t.id == id)
        .unwrap_or_else(|| panic!("no bus {id}"));
    assert_eq!(t.plugins.len(), 1, "{id}: one reverb");
    t.plugins[0].clone()
}

fn sends(d: &ProjectDoc, id: &str) -> Vec<(String, f64)> {
    let t = d.tracks.iter().find(|t| t.id == id).expect("a lane");
    t.sends.iter().map(|s| (s.to.clone(), s.level)).collect()
}

#[test]
fn a_new_project_sends_its_lanes_to_a_shared_plate_and_hall() {
    let mut p = Project::scaffolded("song").with_core_parts(&LANE_MODULES);
    let d = p.doc();
    let plate = bus(&d, PLATE);
    assert_eq!(plate.plugin_type, "Dragonfly Plate");
    assert_eq!(
        (plate.params["Decay"], plate.params["Low Cut"], plate.params["@mix"]),
        (0.6, 200.0, 1.0)
    );
    let hall = bus(&d, HALL);
    assert_eq!(hall.plugin_type, "Dragonfly Hall");
    assert_eq!((hall.params["Decay"], hall.params["Low Cut"]), (1.7, 150.0));
    assert_eq!(hall.params["Late Level"], 50.0, "the engine module's own level stays");
    assert_eq!(sends(&d, "melody"), [(PLATE.to_owned(), 0.25), (HALL.to_owned(), 0.2)]);
    assert_eq!(sends(&d, "pad"), [(HALL.to_owned(), 0.35)]);
}

#[test]
fn on_a_library_without_dragonfly_the_buses_play_the_default_reverb_untouched() {
    let mut p = Project::scaffolded("song").with_core_parts(&LANE_MODULES);
    let lib = format!("{HOME}/libraries/k7-core/modules/audio/reverb");
    let gone: Vec<String> = p
        .files()
        .into_keys()
        .filter(|f| f.starts_with(&format!("{lib}/engines/dragonfly-")))
        .collect();
    assert!(!gone.is_empty());
    for f in gone {
        song_edit::Fs::remove(&mut p.fs, &f).expect("a removal");
    }
    song_edit::Fs::write_atomic(&mut p.fs, &format!("{lib}/module.k7x"), b"engine(\"tracktion\")\n").expect("a write");
    let d = p.doc();
    for id in [PLATE, HALL] {
        let r = bus(&d, id);
        assert_eq!(r.plugin_type, "Reverb", "{id}");
        assert!(
            !r.params.contains_key("Low Cut"),
            "{id}: no Dragonfly setting reaches it"
        );
    }
}
