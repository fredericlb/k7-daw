//! server_hardening.rs — what a peer of another machine not yet paired cannot do: take the sockets the machine
//! keeps for itself, send a frame of megabytes, or stay connected unpaired; and a render still running at the
//! quit keeps the engine allocated rather than freed under it.

use crate::harness::{Server, eventually};
use k7_runtime_server::engine::fake::{self, render};
use k7_runtime_server::server::ServeConfig;
use k7_runtime_server::server::ctx::{LOOPBACK_RESERVED, MAX_CONNECTIONS, MAX_UNTRUSTED_REMOTE};
use serde_json::json;
use std::time::Duration;

fn remote(unpaired_ms: u64) -> ServeConfig {
    let mut c = ServeConfig::new(0);
    c.timers.peer_as = Some("192.168.1.20");
    c.timers.unpaired_timeout = Duration::from_millis(unpaired_ms);
    c
}

#[tokio::test]
async fn unpaired_peers_of_the_lan_cannot_take_the_machines_own_sockets() {
    let s = Server::start(ServeConfig::new(0));
    let mut held = Vec::new();
    for _ in 0..MAX_UNTRUSTED_REMOTE {
        held.push(
            s.ctx
                .register("192.168.1.20".into())
                .expect("under the cap"),
        );
    }
    assert!(
        s.ctx.register("192.168.1.21".into()).is_none(),
        "one unpaired peer too many"
    );
    for _ in held.len()..MAX_CONNECTIONS {
        held.push(
            s.ctx
                .register("127.0.0.1".into())
                .expect("the machine's own"),
        );
    }
    assert!(s.ctx.register("127.0.0.1".into()).is_none());
    const { assert!(MAX_UNTRUSTED_REMOTE <= MAX_CONNECTIONS - LOOPBACK_RESERVED) };
}

#[tokio::test]
async fn an_unpaired_peer_sending_megabytes_is_closed_and_a_small_frame_is_answered() {
    let s = Server::start(remote(60_000));
    let mut w = s.connect().await;
    assert!(w.ask(r#"{"type":"whoami"}"#).await.contains("whoami"));
    let big = json!({"type": "whoami", "pad": "x".repeat(1024 * 1024)}).to_string();
    let _ =
        futures_util::SinkExt::send(&mut w.0, tokio_tungstenite::tungstenite::Message::text(big))
            .await;
    eventually("the peer is closed", || s.ctx.client_count() == 0).await;
}

#[tokio::test]
async fn an_unpaired_peer_is_closed_after_its_time_and_a_local_one_stays() {
    let s = Server::start(remote(300));
    let _w = s.connect().await;
    eventually("one client", || s.ctx.client_count() == 1).await;
    eventually("the unpaired peer is closed", || s.ctx.client_count() == 0).await;
    let mut local = ServeConfig::new(0);
    local.timers.unpaired_timeout = Duration::from_millis(300);
    let l = Server::start(local);
    let mut w = l.connect().await;
    tokio::time::sleep(Duration::from_millis(800)).await;
    assert!(w.ask(r#"{"type":"whoami"}"#).await.contains("whoami"));
}

#[test]
fn a_render_still_running_at_the_quit_keeps_the_engine_allocated() {
    let mut s = Server::start(ServeConfig::new(0));
    let out = "/m32/render/held-at-quit";
    render::script(
        out,
        render::Script {
            hold: true,
            manifest: "{}".into(),
            ..render::Script::default()
        },
    );
    let rt = tokio::runtime::Runtime::new().unwrap();
    rt.block_on(async {
        let mut w = s.connect().await;
        let msg =
            json!({"type": "render", "id": "j", "doc": {"name": "m", "tracks": []}, "outDir": out});
        w.send(&msg.to_string()).await;
        eventually("the bounce began", || render::asked(out).len() == 1).await;
    });
    assert_eq!(s.stop(), 0);
    let alive = fake::with_state(&s.engine, |_| ()).is_some();
    render::release(out);
    assert!(alive, "the host was freed under a running render");
}
