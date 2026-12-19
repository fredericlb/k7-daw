//! engine_abi_layout.rs — the C ABI held to k7-runtime's headers beyond the names: every function of every table
//! and every callback has the header's signature, and every struct the header's size, alignment, offsets and field sizes,
//! as the system's C compiler lays them out from the headers themselves.
//! What a reader gets wrong: fields are compared by position, since a Rust name may differ (`ty` for `type`).

// The layouts are compiled with the system's C compiler, which this test asks for on Unix only.
#![cfg_attr(not(unix), allow(dead_code, unused_imports))]

use k7_runtime_server::engine::cli::K7CliApi;
use k7_runtime_server::engine::ffi::*;
use k7_runtime_server::engine::machine::*;
use k7_runtime_server::engine::plugins::*;
use k7_runtime_server::engine::project::K7ProjectApi;
use k7_runtime_server::engine::render::*;
use k7_runtime_server::engine::state::*;
use k7_runtime_server::engine::transport::K7TransportApi;
use std::mem::{align_of, offset_of, size_of};

const CAPI: &str = "apps/k7-daw-engine/k7-runtime/engine/capi";
const HEADERS: &[&str] = &[
    "k7_engine.h",
    "k7_engine_core.h",
    "k7_engine_project.h",
    "k7_engine_transport.h",
    "k7_engine_state.h",
    "k7_engine_plugins.h",
    "k7_engine_machine.h",
    "k7_engine_render.h",
    "k7_engine_cli.h",
];
const RUST: &[&str] = &[
    "ffi.rs",
    "project.rs",
    "transport.rs",
    "state.rs",
    "plugins.rs",
    "machine.rs",
    "render.rs",
    "cli.rs",
];

/// The size of the field `pick` reaches, with no value of `T` at hand.
fn field_size<T, F>(_pick: fn(&T) -> &F) -> usize {
    size_of::<F>()
}

/// `(name, size, align, offset and size of each field)` of each Rust struct, in declaration order.
macro_rules! layouts {
    ($($ty:ident { $($f:ident),* })*) => {
        vec![$((
            stringify!($ty),
            size_of::<$ty>(),
            align_of::<$ty>(),
            vec![$([offset_of!($ty, $f), field_size::<$ty, _>(|s| &s.$f)]),*].concat(),
        )),*]
    };
}

fn rust_layouts() -> Vec<(&'static str, usize, usize, Vec<usize>)> {
    layouts! {
        K7Str { ptr, len }
        K7AudioTiming { buffer_frames, sample_rate }
        K7Warning { session, subject, message }
        K7SessionInfo { id, project, loaded, playing, track_count }
        K7AudioDevice { name, ty, inputs, outputs, current, current_input, is_default }
        K7IntList { ptr, len }
        K7ChannelLevel { db, found }
        K7ChannelPitch { hz, clarity }
        K7InputDevice { name, channels, channel_count, enabled }
        K7CallbackCost { mean_seconds, max_seconds, min_seconds, runs, deadline_seconds }
        K7BroadcastInfo { frames, lost_frames, sample_rate }
        K7PluginInfo { name, format, manufacturer, instrument, role, category, id }
        K7PluginInstance { id, name, has_native_ui }
        K7Preset { name, source, index, path }
        K7RenderOutcome { code, manifest, error }
        K7Envelope { min, max }
        K7TakeInfo { file, seconds, damaged }
        K7WaveformEntry { key, points, count }
        K7PlatterEntry { id, seconds }
        K7RecorderEntry { id, recording, seconds, takes, take_count, envelope, envelope_count, envelope_from }
        K7LoadEntry { id, cpu, bytes }
        K7StateFrame {
            session, playing, playhead, loop_on, loop_start, loop_end, levels, level_count, input_levels,
            input_level_count, armed, armed_count, record_enabled, master_db, master_clipped, waveforms,
            waveform_count, platters, platter_count, recorders, recorder_count, has_load, loads, load_count,
            process_bytes, console_clipped, loudness_blocks, loudness_block_count
        }
        K7ParamValue { name, value }
        K7ParamState { label, value }
        K7ParamInfo { name, value, min, max, has_default, def, states, state_count }
        K7StateSinks { ctx, state, recorded, params, params_live }
        K7EngineApi { abi, size, core, project, transport, state, plugins, machine, render, cli }
    }
}

/// The text between `open` and its matching close, from `at` (which is just past `open`).
fn balanced(text: &str, at: usize, open: char, close: char) -> &str {
    let mut depth = 1;
    for (i, c) in text[at..].char_indices() {
        if c == open {
            depth += 1;
        } else if c == close {
            depth -= 1;
            if depth == 0 {
                return &text[at..at + i];
            }
        }
    }
    panic!("unbalanced {open}");
}

/// `list` cut at its top-level commas.
fn split_top(list: &str) -> Vec<String> {
    let (mut out, mut depth, mut cur) = (Vec::new(), 0i32, String::new());
    for c in list.chars() {
        match c {
            '(' | '<' => depth += 1,
            ')' | '>' => depth -= 1,
            ',' if depth == 0 => {
                out.push(std::mem::take(&mut cur));
                continue;
            }
            _ => {}
        }
        cur.push(c);
    }
    out.push(cur);
    out.into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// A C type as Rust spells it, spaces dropped: `const K7Host*` is `*constK7Host`.
fn c_type(t: &str) -> String {
    let t = t.trim();
    let stars = t.matches('*').count();
    let konst = t.starts_with("const ");
    let base = t.trim_start_matches("const ").trim_end_matches('*').trim();
    let base = match base {
        "int32_t" => "i32",
        "uint32_t" => "u32",
        "int64_t" => "i64",
        "uint64_t" => "u64",
        "uint8_t" => "u8",
        "size_t" => "usize",
        "double" => "f64",
        "float" => "f32",
        "char" => "c_char",
        "void" if stars > 0 => "c_void",
        "void" => "()",
        other => other,
    };
    let ptr = if konst { "*const" } else { "*mut" };
    format!("{}{base}", ptr.repeat(stars))
}

/// A C parameter's type, its name dropped.
fn c_param(p: &str) -> String {
    let p = p.trim();
    let cut = p
        .rfind(|c: char| c == '*' || c.is_whitespace())
        .map_or(p.len(), |i| i + 1);
    c_type(&p[..cut])
}

/// `ret (*name)(params)` from a header line: the name, and the signature as `(a,b)->r`.
fn c_signature(line: &str) -> Option<(String, String)> {
    let at = line.find("(*")?;
    let ret = c_type(line[..at].trim_start_matches("typedef "));
    let name_end = at + 2 + line[at + 2..].find(')')?;
    let name = line[at + 2..name_end].to_string();
    let open = name_end + 1 + line[name_end + 1..].find('(')? + 1;
    let params = balanced(line, open, '(', ')');
    let params: Vec<String> = split_top(params)
        .iter()
        .filter(|p| *p != "void")
        .map(|p| c_param(p))
        .collect();
    Some((name, format!("({})->{ret}", params.join(","))))
}

/// A Rust `unsafe extern "C" fn(…) -> r` as `(a,b)->r`, names and spaces dropped.
fn rust_signature(ty: &str) -> String {
    let ty: String = ty.chars().filter(|c| !c.is_whitespace()).collect();
    let at = ty.find("fn(").expect("a fn type") + 3;
    let params = balanced(&ty, at, '(', ')');
    let rest = &ty[at + params.len() + 1..];
    let ret = rest
        .strip_prefix("->")
        .map_or("()".to_string(), |r| r.trim_end_matches('>').to_string());
    let params: Vec<String> = split_top(params)
        .iter()
        .map(|p| p.split_once(':').map_or(p.as_str(), |(_, t)| t).to_string())
        .collect();
    format!("({})->{ret}", params.join(","))
}

/// Every function pointer the Rust side declares: a table's fields and the `Option<fn>` callbacks.
fn rust_signatures() -> Vec<(String, String)> {
    let mut out = Vec::new();
    for file in RUST {
        let text = crate::repo_file(&format!(
            "apps/k7-daw-backend/packages/k7-runtime-server/src/engine/{file}"
        ));
        for (i, _) in text.match_indices("extern \"C\" fn(") {
            // What names the type: `name: unsafe`, or `type Name = Option<unsafe`, across lines.
            let before = text[..i]
                .trim_end()
                .trim_end_matches("unsafe")
                .trim_end()
                .trim_end_matches("Option<")
                .trim_end()
                .trim_end_matches([':', '='])
                .trim_end();
            let name = before
                .rsplit(|c: char| !(c.is_alphanumeric() || c == '_'))
                .next()
                .unwrap_or("")
                .to_string();
            let start = i + "extern \"C\" fn(".len();
            let params = balanced(&text, start, '(', ')');
            let tail = &text[start + params.len() + 1..];
            let end = tail.find([',', ';', '\n']).unwrap_or(tail.len());
            let ty = format!("fn({params}){}", &tail[..end]);
            if !name.is_empty() && name != "fn" {
                out.push((name, rust_signature(&ty)));
            }
        }
    }
    out
}

#[test]
fn every_function_and_callback_has_its_headers_signature() {
    let rust = rust_signatures();
    let mut checked = 0;
    for h in HEADERS {
        let header = crate::repo_file(&format!("{CAPI}/{h}"));
        for line in header.lines() {
            let Some((name, sig)) = c_signature(line) else {
                continue;
            };
            let mine: Vec<&String> = rust
                .iter()
                .filter(|(n, _)| *n == name)
                .map(|(_, s)| s)
                .collect();
            assert!(!mine.is_empty(), "{h}: {name} has no Rust side");
            assert!(
                mine.contains(&&sig),
                "{h}: {name} is {sig} in C, {mine:?} in Rust"
            );
            checked += 1;
        }
    }
    assert!(checked > 100, "only {checked} signatures read");
}

/// Every struct of the headers with its field names, for the C side's layout program.
fn header_structs() -> Vec<(String, Vec<String>)> {
    let mut out = Vec::new();
    for h in HEADERS {
        let header = crate::repo_file(&format!("{CAPI}/{h}"));
        for (i, _) in header.match_indices("struct K7") {
            let rest = &header[i + 7..];
            let Some(name_end) = rest.find(' ') else {
                continue;
            };
            if !rest[name_end..].starts_with(" {") {
                continue;
            }
            let name = rest[..name_end].to_string();
            let body = balanced(rest, name_end + 2, '{', '}');
            let fields = body
                .lines()
                .map(str::trim)
                .filter(|l| !l.is_empty() && !l.starts_with("/*") && !l.starts_with("//"))
                .filter_map(|l| match c_signature(l) {
                    Some((n, _)) => Some(n),
                    None => l
                        .trim_end_matches(';')
                        .split_whitespace()
                        .last()
                        .map(|w| w.trim_start_matches('*').to_string()),
                })
                .collect();
            out.push((name, fields));
        }
    }
    out
}

/// The headers' layouts as the C compiler gives them: `name size align offset…` per struct.
#[cfg(unix)]
fn c_layouts() -> Vec<(String, usize, usize, Vec<usize>)> {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../..");
    let dir = std::env::temp_dir().join(format!("k7-abi-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut c = String::from("#include <stdio.h>\n#include <stddef.h>\n");
    for h in HEADERS {
        c.push_str(&format!("#include \"{h}\"\n"));
    }
    c.push_str("int main(void) {\n");
    for (name, fields) in header_structs() {
        c.push_str(&format!(
            "  printf(\"{name} %zu %zu\", sizeof({name}), _Alignof({name}));\n"
        ));
        for f in fields {
            c.push_str(&format!(
                "  printf(\" %zu %zu\", offsetof({name}, {f}), sizeof((({name}*)0)->{f}));\n"
            ));
        }
        c.push_str("  printf(\"\\n\");\n");
    }
    c.push_str("  return 0;\n}\n");
    std::fs::write(dir.join("abi.c"), c).unwrap();
    let built = std::process::Command::new("cc")
        .args([
            "-std=c11",
            "-I",
            &format!("{root}/{CAPI}"),
            "abi.c",
            "-o",
            "abi",
        ])
        .current_dir(&dir)
        .status()
        .expect("a C compiler");
    assert!(built.success(), "the headers did not compile");
    let out = std::process::Command::new(dir.join("abi"))
        .output()
        .unwrap();
    let _ = std::fs::remove_dir_all(&dir);
    String::from_utf8(out.stdout)
        .unwrap()
        .lines()
        .map(|l| {
            let mut w = l.split_whitespace();
            let name = w.next().unwrap().to_string();
            let n: Vec<usize> = w.map(|x| x.parse().unwrap()).collect();
            (name, n[0], n[1], n[2..].to_vec())
        })
        .collect()
}

#[cfg(unix)]
#[test]
fn every_struct_has_its_headers_size_alignment_and_offsets() {
    let c = c_layouts();
    let tables = [
        ("K7CoreApi", size_of::<K7CoreApi>()),
        ("K7ProjectApi", size_of::<K7ProjectApi>()),
        ("K7TransportApi", size_of::<K7TransportApi>()),
        ("K7StateApi", size_of::<K7StateApi>()),
        ("K7PluginsApi", size_of::<K7PluginsApi>()),
        ("K7MachineApi", size_of::<K7MachineApi>()),
        ("K7RenderApi", size_of::<K7RenderApi>()),
        ("K7CliApi", size_of::<K7CliApi>()),
    ];
    for (name, size) in tables {
        let got = c
            .iter()
            .find(|l| l.0 == name)
            .unwrap_or_else(|| panic!("no {name} in C"));
        assert_eq!(got.1, size, "{name}'s size");
    }
    let rust = rust_layouts();
    for (name, size, align, offsets) in &rust {
        let got = c
            .iter()
            .find(|l| l.0 == *name)
            .unwrap_or_else(|| panic!("no {name} in C"));
        assert_eq!(
            (got.1, got.2, &got.3),
            (*size, *align, offsets),
            "{name}: C, then Rust"
        );
    }
    let value_structs = c.iter().filter(|l| !l.0.ends_with("Api")).count();
    assert_eq!(
        value_structs + 1,
        rust.len(),
        "a struct of the headers has no layout here"
    );
}
