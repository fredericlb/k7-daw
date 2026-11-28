//! fake_engine.rs — an engine that only listens, for the supervisor's tests: `k7-fake-engine <port>` binds
//! `$STUDIO_ENGINE_HOST:<port>` (loopback unless told), says so, its safe mode and its pid on stdout, and accepts
//! until killed or until the test that started it is gone (`k7_local::test_owner`).

use std::io::Write;
use std::net::TcpListener;

fn main() {
    k7_local::test_owner::exit_with_owner();
    let port = std::env::args().nth(1).unwrap_or_default();
    let host = std::env::var("STUDIO_ENGINE_HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let listener = TcpListener::bind(format!("{host}:{port}")).expect("the engine's port");
    let safe = std::env::var("STUDIO_ENGINE_SAFE_MODE").unwrap_or_default();
    println!(
        "fake engine on :{port}, safe mode {safe}, pid {}",
        std::process::id()
    );
    let _ = std::io::stdout().flush();
    for conn in listener.incoming() {
        drop(conn);
    }
}
