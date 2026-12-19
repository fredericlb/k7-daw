// track_strip.rs — `track strip <track> <chain>`: a library chain's modules COPIED into a lane's chain, after its own and before its sends.
// A reader would get wrong that a strip is referenced: it is copied under fresh ids, and the lane owns and tunes its copy from then on.

use super::chain_resolve::{find_by, library_chains};
use super::shared::{Done, split_words};
use crate::host::{Host, Thrown};
use k7x::edit::Value;
use song::routing::split_port;
use song::templates::Layout;
use song_edit::chain_data::{Chain, Item, Link, Step};
use song_edit::chain_item_edit::{chain_file_path, is_chain_project};
use song_edit::chain_project::read_chain_project;
use song_edit::format_chain::format_chain;
use song_edit::workspace_doc::ws_write_text;
use song_edit::workspace_file::{k7x_data, ws_read};

const VERB: &str = "track strip";
/// The folder of a library's chains where the strips per instrument family live.
const STRIPS: &str = "strips/";
const MIX: &str = "MIX";

/// An item with a fresh id, every other key kept.
fn renamed(it: &Item, id: String) -> Item {
    match it {
        Value::Map(m) => Value::Map(
            m.iter()
                .map(|(k, v)| {
                    if k == "id" {
                        (k.clone(), Value::Str(id.clone()))
                    } else {
                        (k.clone(), v.clone())
                    }
                })
                .collect(),
        ),
        other => other.clone(),
    }
}

/// The template's module steps under fresh ids; its links are the template's own and stay behind.
fn copied_steps(tpl: &Chain, h: &mut Host) -> Result<Vec<Step>, String> {
    let mut out = Vec::new();
    for s in &tpl.steps {
        match s {
            Step::End(_) => {}
            Step::Call(_) => return Err("it runs a subchain, which a strip cannot carry".to_owned()),
            Step::One(it) => out.push(Step::One(renamed(it, (h.new_id)()))),
            Step::Many(items) => out.push(Step::Many(items.iter().map(|it| renamed(it, (h.new_id)())).collect())),
        }
    }
    if out.is_empty() {
        return Err("it holds no module".to_owned());
    }
    Ok(out)
}

/// The strips every library offers, for the refusal that names none of them.
fn strip_refs(h: &Host) -> Vec<String> {
    library_chains(h)
        .into_iter()
        .filter(|c| c.path.starts_with(STRIPS))
        .map(|c| c.ref_)
        .collect()
}

/// `track strip <track> <chain>` — load a channel strip on a lane.
pub fn track_strip(a: &str, h: &mut Host) -> Done {
    let words = split_words(a);
    let (Some(lane_arg), Some(want)) = (words.first(), words.get(1)) else {
        h.refuse([format!(
            "usage: {VERB} <track> <chain> (e.g. {VERB} bass @k7-core/strips/bass)"
        )]);
        return Ok(());
    };
    let dir = h.song_path.clone();
    if !is_chain_project(&*h.fs, &dir) {
        h.refuse([format!(
            "{VERB}: a strip is copied into a lane's chain file, and only a chain project has them"
        )]);
        return Ok(());
    }
    let lane = split_port(lane_arg).0.to_owned();
    let cp = read_chain_project(&*h.fs, &dir)?;
    let Some(at) = cp.nodes.get(&lane).filter(|n| n.track.is_some()) else {
        h.refuse([format!("no track \"{lane}\" in this project")]);
        return Ok(());
    };
    if at.item.is_some() || at.sub.is_some() {
        h.refuse([format!(
            "{VERB}: \"{lane}\" sits in a side-by-side step — not a lane chain"
        )]);
        return Ok(());
    }
    let chains = library_chains(h);
    let named = song::modules::types::library_ref_parts(want);
    let path = named.map_or(*want, |(_, rest)| rest).trim_matches('/');
    let found = find_by(&chains, named.map(|(l, _)| l), path)
        .or_else(|| find_by(&chains, named.map(|(l, _)| l), &format!("{STRIPS}{path}")))
        .cloned();
    let Some(found) = found else {
        h.refuse([format!(
            "{VERB}: no chain '{want}' — the strips are {}",
            strip_refs(h).join(", ")
        )]);
        return Ok(());
    };
    if found.layout != Layout::File {
        h.refuse([format!(
            "{VERB}: {} is a folder chain — a strip is one chain file",
            found.ref_
        )]);
        return Ok(());
    }
    let text = ws_read(&*h.fs, &found.at)?;
    let tpl = Chain::from_value(&k7x_data(&found.at, &text)?);
    let steps = match copied_steps(&tpl, h) {
        Ok(s) => s,
        Err(e) => {
            h.refuse([format!("{VERB}: {} cannot be loaded — {e}", found.ref_)]);
            return Ok(());
        }
    };
    let count = steps.len();
    let mut chain = cp
        .chains
        .get(&at.chain)
        .cloned()
        .ok_or_else(|| Thrown(format!("no chain {}", at.chain)))?;
    let end = match chain.steps.iter().position(|s| matches!(s, Step::End(_))) {
        Some(i) => i,
        None => {
            // A lane chain with no `to` ends on MIX; said outright, since the compile splits off an End-less chain's last module.
            chain.steps.push(Step::End(vec![Link {
                chain: MIX.to_owned(),
                level: None,
                port: None,
                port_first: false,
            }]));
            chain.steps.len() - 1
        }
    };
    chain.steps.splice(end..end, steps);
    let file = chain_file_path(&dir, &at.chain);
    let prev = cp.texts.get(&at.chain).map_or("", String::as_str);
    ws_write_text(h.fs, &file, &format_chain(&chain, prev)?)?;
    h.reload();
    h.log([format!(
        "{lane}: {} loaded — {count} module{} after its own (chains/{}.k7x)",
        found.ref_,
        if count == 1 { "" } else { "s" },
        at.chain
    )]);
    Ok(())
}
