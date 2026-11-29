//! project_baseline.rs — the diff over the socket and the fake engine: each apply carries the changes since the
//! session's baseline, the baseline moves only when the engine took the document, and a reset on either side
//! starts the next diff from nothing.

use crate::harness::{Server, Wire};
use k7_runtime_server::engine::fake;
use k7_runtime_server::server::ServeConfig;
use serde_json::Value;

fn doc(session: &str, tempo: f64, name: &str) -> String {
    format!(
        r#"{{"type":"project","session":"{session}","doc":{{"tempo":{tempo},"tracks":[{{"id":"t1","name":"Drums"}},{{"id":"t2","name":"{name}"}}]}}}}"#
    )
}

/// What the engine was handed with each apply, as `(session, kinds)`.
fn lists(s: &Server) -> Vec<(String, Vec<String>)> {
    fake::with_state(&s.engine, |st| st.project.change_lists.clone())
        .unwrap()
        .into_iter()
        .map(|(session, json)| {
            let list: Value = serde_json::from_str(&json).unwrap();
            let kinds = list["changes"]
                .as_array()
                .unwrap()
                .iter()
                .map(|c| c["kind"].as_str().unwrap().to_owned())
                .collect();
            (session, kinds)
        })
        .collect()
}

async fn applied(w: &mut Wire, text: &str) {
    w.send(text).await;
    // busy, then applied or an error, then busy again.
    for _ in 0..3 {
        w.text().await;
    }
}

#[tokio::test]
async fn the_second_document_is_diffed_against_the_first() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    applied(&mut w, &doc("k7:a", 140.0, "Bass")).await;
    applied(&mut w, &doc("k7:b", 140.0, "Bass")).await;
    let got = lists(&s);
    assert_eq!(got[0].1, ["TrackAdded", "TrackAdded"]);
    assert_eq!(got[1].1, ["TempoChanged"]);
    assert_eq!(
        got[2].1,
        ["TempoChanged", "TrackAdded", "TrackAdded"],
        "a session of its own starts from nothing"
    );
}

#[tokio::test]
async fn a_song_with_no_baseline_is_listed_as_a_rebuild_and_the_next_one_is_not() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    applied(&mut w, &doc("k7:a", 140.0, "Bass")).await;
    let lists = fake::with_state(&s.engine, |st| st.project.change_lists.clone()).unwrap();
    let verdict =
        |i: usize| serde_json::from_str::<Value>(&lists[i].1).unwrap()["fullRebuild"].clone();
    assert_eq!(
        (verdict(0), verdict(1)),
        (Value::Bool(true), Value::Bool(false))
    );
    assert!(
        serde_json::from_str::<Value>(&lists[0].1).unwrap()["changes"][0]
            .get("track")
            .is_none()
    );
}

#[tokio::test]
async fn a_document_the_engine_refused_is_not_the_baseline() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    fake::with_state(&s.engine, |st| {
        st.project.apply_error = Some("no plugin".into())
    });
    applied(&mut w, &doc("k7:a", 140.0, "Bass")).await;
    fake::with_state(&s.engine, |st| st.project.apply_error = None);
    applied(&mut w, &doc("k7:a", 140.0, "Bass")).await;
    let got = lists(&s);
    assert_eq!(got[1].1, ["TempoChanged"]);
    assert_eq!(
        got[2].1,
        ["TempoChanged"],
        "the refused tempo is still a change"
    );
}

#[tokio::test]
async fn a_flush_and_an_engine_side_reset_both_start_the_next_diff_from_nothing() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    assert!(
        w.ask(r#"{"type":"flush","session":"k7:a"}"#)
            .await
            .contains("flushed")
    );
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    // The engine forgets the project on its own, as it does for one nobody drives.
    fake::with_state(&s.engine, |st| st.project.renew("k7:a"));
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    let got = lists(&s);
    assert_eq!(got[1].1, ["TrackAdded", "TrackAdded"]);
    assert_eq!(got[2].1, ["TrackAdded", "TrackAdded"]);
}

#[tokio::test]
async fn a_tracks_update_is_diffed_as_the_document_it_makes() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    w.send(r#"{"type":"tracks","session":"k7:a","tracks":[{"id":"t2","name":"Keys"}]}"#)
        .await;
    crate::harness::eventually("the update", || lists(&s).len() == 2).await;
    applied(&mut w, &doc("k7:a", 120.0, "Keys")).await;
    let got = lists(&s);
    assert_eq!(got[1].1, ["TrackRenamed"]);
    assert!(
        got[2].1.is_empty(),
        "the baseline holds the merged track: {:?}",
        got[2]
    );
}

#[tokio::test]
async fn a_project_opened_takes_the_slot_over_and_the_slot_starts_again() {
    let s = Server::start(ServeConfig::new(0));
    fake::with_state(&s.engine, |st| st.project.slot_loaded = true);
    let mut w = s.connect().await;
    applied(&mut w, &doc("slot", 120.0, "Bass")).await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    applied(&mut w, &doc("slot", 120.0, "Bass")).await;
    let got = lists(&s);
    assert_eq!(got[2].0, "slot");
    assert_eq!(got[2].1, ["TrackAdded", "TrackAdded"]);
}

#[tokio::test]
async fn a_tracks_update_carries_the_send_plan_of_the_song_it_makes() {
    let s = Server::start(ServeConfig::new(0));
    let mut w = s.connect().await;
    applied(&mut w, &doc("k7:a", 120.0, "Bass")).await;
    w.send(r#"{"type":"tracks","session":"k7:a","tracks":[{"id":"t1","sends":[{"to":"t2","level":0.5,"enabled":true}]}]}"#).await;
    crate::harness::eventually("the update", || lists(&s).len() == 2).await;
    let plan = fake::with_state(&s.engine, |st| st.project.track_plans[0].clone()).unwrap();
    assert_eq!(plan["steps"][0]["index"], 0);
    let sends = plan["sendPlan"].as_array().unwrap();
    assert_eq!(sends.len(), 1);
    assert_eq!(
        (
            sends[0]["to"].as_str(),
            sends[0]["bus"].as_i64(),
            sends[0]["firstOnBus"].as_bool()
        ),
        (Some("t2"), Some(1), Some(true))
    );
    assert_eq!(lists(&s)[1].1, ["SendsRewired", "TrackRenamed"]);
}
