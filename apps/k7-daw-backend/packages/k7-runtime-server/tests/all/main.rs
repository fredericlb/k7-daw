//! The crate's tests in one binary: one module per part, one line each.

mod catalogue;
mod cli;
mod diff;
mod diff_cases;
mod doc_bounds;
mod engine_abi;
mod engine_abi_layout;
mod engine_fake;
mod harness;
mod machine_socket;
mod pairing_gate;
mod pairing_loopback;
mod pairing_store;
mod plugin_units;
mod project_baseline;
mod project_socket;
mod render_socket;
mod server_hardening;
mod server_loudness;
mod server_plugins;
mod server_socket;
mod server_state;
mod server_timers;
mod server_units;
mod stream;
mod supersede;
mod wire_json;

/// A file of the repo, by its path from the root.
pub fn repo_file(path: &str) -> String {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../..");
    std::fs::read_to_string(format!("{root}/{path}")).unwrap_or_else(|e| panic!("{path}: {e}"))
}
