//! tests_pairing.rs — the door of a device whose engine pairs loopback (a host with a launch secret): the front
//! shows the engine's token before it asks for the door's key, which that engine gives no other socket.

use super::*;

#[tokio::test]
async fn the_door_key_is_read_from_an_engine_that_pairs_loopback() {
    let held = Arc::new(std::sync::Mutex::new("key-P".to_string()));
    let engine = fake_engine_pairing("P1", held, true).await;
    let a = device("pairs", "none").await;
    register(&a, "P1", ENGINE_TOKEN, engine).await;
    a.lan().set_forced(true);
    let door = a.door().await.expect("the door is bound");
    let r = send(door, "GET", "/lan/hello", &[("x-k7-engine", "key-P")], "").await;
    assert_eq!(r.status, 200, "{}", r.body);
}
