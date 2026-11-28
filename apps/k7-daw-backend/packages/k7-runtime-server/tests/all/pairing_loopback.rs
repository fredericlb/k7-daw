//! pairing_loopback.rs — the engine of a host that runs with a launch secret (`STUDIO_ENGINE_PAIR_LOOPBACK=1`):
//! a loopback socket is a stranger until it shows the engine's token, at the gate and over a real socket.

use super::pairing_store::temp_store;
use crate::harness::{Server, eventually};
use k7_runtime_server::pairing::gate::{Gate, GateConfig, MAX_UNTRUSTED_BYTES, Out};
use k7_runtime_server::pairing::store::Pairing;
use k7_runtime_server::server::ServeConfig;
use serde_json::{Value, json};
use std::time::Duration;

const LOCAL: &str = "127.0.0.1";
const LAN: &str = "192.168.1.20";
const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef";
const SUPERVISOR: u64 = 1;
const STRANGER: u64 = 2;
const PHONE: u64 = 3;

fn gate() -> Gate {
    let cfg = GateConfig {
        engine_id: "eng".into(),
        engine_token: TOKEN.into(),
        boot_id: "boot".into(),
        allowed_origins: Vec::new(),
        pair_loopback: true,
    };
    Gate::new(Pairing::open(temp_store("loopback")), cfg)
}

fn say(g: &Gate, id: u64, ip: &str, msg: Value) -> Option<Vec<Out>> {
    let ty = msg["type"].as_str().unwrap_or("").to_string();
    g.screen_message(id, ip, &msg, &ty)
}

fn reply(out: Option<Vec<Out>>) -> Value {
    match out.expect("answered").into_iter().next() {
        Some(Out::Reply(v)) => v,
        other => panic!("not a reply: {other:?}"),
    }
}

#[test]
fn an_unpaired_loopback_socket_learns_the_id_and_does_nothing() {
    let g = gate();
    let who = reply(say(&g, STRANGER, LOCAL, json!({"type": "whoami"})));
    assert_eq!(
        who,
        json!({"type": "whoami", "id": "eng", "boot": "boot", "needsPairing": true})
    );
    for ty in ["project", "lan-open", "list-paired-devices", "render"] {
        let r = reply(say(
            &g,
            STRANGER,
            LOCAL,
            json!({ "type": ty, "open": true }),
        ));
        assert_eq!(r["code"], "unpaired", "{ty}");
    }
    let asked = reply(say(&g, STRANGER, LOCAL, json!({"type": "pair-request"})));
    assert_eq!(asked["code"], "unpaired");
    let wrong = reply(say(
        &g,
        STRANGER,
        LOCAL,
        json!({"type": "pair", "key": "x"}),
    ));
    assert_eq!(wrong["code"], "unpaired");
    assert!(!g.is_trusted(STRANGER));
    assert!(!g.lan_open());
    assert!(g.locals().is_empty());
    assert!(
        g.screen_frame_size(STRANGER, LOCAL, MAX_UNTRUSTED_BYTES + 1)
            .is_some()
    );
}

#[test]
fn the_token_makes_a_loopback_socket_the_machine() {
    let g = gate();
    let paired = reply(say(
        &g,
        SUPERVISOR,
        LOCAL,
        json!({"type": "pair", "key": TOKEN}),
    ));
    assert_eq!(paired, json!({"type": "paired"}));
    assert!(g.is_trusted(SUPERVISOR) && g.is_local(SUPERVISOR));
    assert_eq!(g.locals(), vec![SUPERVISOR]);
    assert!(say(&g, SUPERVISOR, LOCAL, json!({"type": "project"})).is_none());
    let listed = reply(say(
        &g,
        SUPERVISOR,
        LOCAL,
        json!({"type": "list-paired-devices"}),
    ));
    assert_eq!(listed["type"], "paired-devices");
    // A request a stranger's socket could watch goes to the paired socket alone.
    let out = say(
        &g,
        PHONE,
        LAN,
        json!({"type": "pair-request", "name": "iPhone"}),
    )
    .unwrap();
    assert!(matches!(&out[1], Out::ToLocals(_)));
    assert_eq!(g.locals(), vec![SUPERVISOR]);
    assert!(
        g.screen_frame_size(SUPERVISOR, LOCAL, MAX_UNTRUSTED_BYTES + 1)
            .is_none()
    );
}

#[test]
fn a_device_key_shown_over_loopback_drives_but_never_manages() {
    let g = gate();
    say(&g, SUPERVISOR, LOCAL, json!({"type": "pair", "key": TOKEN}));
    let pending = reply(say(
        &g,
        PHONE,
        LAN,
        json!({"type": "pair-request", "name": "iPhone"}),
    ));
    let out = say(
        &g,
        SUPERVISOR,
        LOCAL,
        json!({"type": "pair-approve", "requestId": pending["requestId"]}),
    )
    .unwrap();
    let Out::To(_, approved) = &out[0] else {
        panic!("{out:?}")
    };
    let key = approved["key"].as_str().unwrap();
    let paired = reply(say(
        &g,
        STRANGER,
        LOCAL,
        json!({"type": "pair", "key": key}),
    ));
    assert_eq!(paired["type"], "paired");
    assert!(g.is_trusted(STRANGER) && !g.is_local(STRANGER));
    let r = reply(say(
        &g,
        STRANGER,
        LOCAL,
        json!({"type": "list-paired-devices"}),
    ));
    assert_eq!(r["code"], "local-only");
}

fn strict() -> ServeConfig {
    let mut c = ServeConfig::new(0);
    c.engine_id = "e1".into();
    c.engine_token = TOKEN.into();
    c.pair_loopback = true;
    c
}

#[tokio::test]
async fn whoami_hands_the_token_to_a_socket_that_showed_it_alone() {
    let s = Server::start(strict());
    let mut stranger = s.connect().await;
    let who: Value = serde_json::from_str(&stranger.ask(r#"{"type":"whoami"}"#).await).unwrap();
    assert_eq!(who["needsPairing"], true);
    assert!(who.get("token").is_none());
    let mut machine = s.connect().await;
    let pair = json!({"type": "pair", "key": TOKEN}).to_string();
    assert_eq!(machine.ask(&pair).await, r#"{"type":"paired"}"#);
    let who: Value = serde_json::from_str(&machine.ask(r#"{"type":"whoami"}"#).await).unwrap();
    assert_eq!(who["token"], TOKEN);
}

#[tokio::test]
async fn a_device_key_shown_over_loopback_is_never_given_the_token() {
    let mut c = strict();
    let file = temp_store("device-over-loopback");
    std::fs::write(
        &file,
        super::pairing_store::fixture("paired-devices.two.json"),
    )
    .unwrap();
    c.pairing_file = Some(file);
    let s = Server::start(c);
    let mut w = s.connect().await;
    let key = "a161d00e5c2473644ac31c2a074848e4be7ffb2a6ac6a541bbfbb94de186e243";
    let paired = w
        .ask(&json!({"type": "pair", "key": key}).to_string())
        .await;
    assert!(paired.contains("\"paired\""), "{paired}");
    let who: Value = serde_json::from_str(&w.ask(r#"{"type":"whoami"}"#).await).unwrap();
    assert_eq!(who["id"], "e1");
    assert!(who.get("token").is_none(), "{who}");
}

#[tokio::test]
async fn an_unpaired_loopback_socket_is_closed_after_its_time() {
    let mut c = strict();
    c.timers.unpaired_timeout = Duration::from_millis(300);
    let s = Server::start(c);
    let _w = s.connect().await;
    eventually("one client", || s.ctx.client_count() == 1).await;
    eventually("the unpaired socket is closed", || {
        s.ctx.client_count() == 0
    })
    .await;
}
