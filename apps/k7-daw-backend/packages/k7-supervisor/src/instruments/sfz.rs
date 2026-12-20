//! sfz.rs — the samples an SFZ program names, and the manifest of one family of a repository built from them:
//! what `examples/instrument_manifest.rs` writes for VSCO 2 CE's strings, brass, woodwinds and percussion. Run at
//! authoring time only; the supervisor reads the manifests it wrote. What a reader gets wrong: a `sample=` value
//! may hold spaces, so it ends at the next opcode or header, never at the first blank.

use super::files::File;

/// Where a value ends: a header, a comment, or the next `opcode=` after a blank.
fn value_end(rest: &str) -> usize {
    let mut end = rest.len();
    for (at, _) in rest.match_indices(['<', '/', '=']) {
        let before = &rest[..at];
        let stop = match rest.as_bytes()[at] {
            b'<' => true,
            b'/' => rest[at..].starts_with("//"),
            _ => before.rfind(char::is_whitespace).is_some_and(|ws| {
                before[ws + 1..]
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_')
            }),
        };
        if stop {
            end = match rest.as_bytes()[at] {
                b'=' => before.rfind(char::is_whitespace).unwrap_or(at),
                _ => at,
            };
            break;
        }
    }
    end
}

/// Every sample `text` names, `default_path` applied and backslashes read as separators, in order, once each.
pub fn sample_refs(text: &str) -> Result<Vec<String>, String> {
    let mut default_path = String::new();
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        let line = line.trim_start();
        if line.starts_with("#include") || line.starts_with("#define") {
            return Err(format!(
                "not read here, a manifest would miss what it brings: {line}"
            ));
        }
        for (op, slot) in [("default_path=", true), ("sample=", false)] {
            let mut from = 0;
            while let Some(at) = line[from..].find(op) {
                let start = from + at;
                let whole =
                    start == 0 || line[..start].ends_with(|c: char| c.is_whitespace() || c == '>');
                let rest = &line[start + op.len()..];
                let value = rest[..value_end(rest)].trim().replace('\\', "/");
                from = start + op.len();
                if !whole {
                    continue;
                }
                if slot {
                    default_path = value;
                } else if !value.starts_with('*') {
                    let path = format!("{default_path}{value}");
                    if !out.contains(&path) {
                        out.push(path);
                    }
                }
            }
        }
    }
    Ok(out)
}

/// The manifest of the programs in `programs` (name, text) whose samples all lie under `family/`, with those samples.
pub fn family_manifest(
    tree: &[File],
    programs: &[(String, String)],
    family: &str,
    base: &str,
) -> Result<String, String> {
    let find = |p: &str| {
        tree.iter()
            .find(|f| f.path == p)
            .ok_or(format!("{p} is not in the repository"))
    };
    let prefix = format!("{family}/");
    let mut chosen: Vec<&File> = Vec::new();
    for (name, text) in programs {
        let refs = sample_refs(text).map_err(|e| format!("{name}: {e}"))?;
        if refs.is_empty() || !refs.iter().all(|r| r.starts_with(&prefix)) {
            continue;
        }
        chosen.push(find(name)?);
        for r in &refs {
            chosen.push(find(r).map_err(|e| format!("{name}: {e}"))?);
        }
    }
    if chosen.is_empty() {
        return Err(format!("no program plays only from {prefix}"));
    }
    chosen.sort_by(|a, b| a.path.cmp(&b.path));
    chosen.dedup_by(|a, b| a.path == b.path);
    let mut text = format!("base\t{base}\n");
    for f in chosen {
        text.push_str(&format!("{}\t{}\t{}\n", f.sha1, f.bytes, f.path));
    }
    Ok(text)
}
