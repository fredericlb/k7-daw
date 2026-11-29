//! plan.rs — which bus every send of a song lands on, decided once: the builder wires it, the diff compares
//! it, and a level change finds its aux send by it. The plan rides inside the document as `sendPlan`.
//! What a reader gets wrong: a muted track that sends is a ROUTING (its output goes to its first destination),
//! not a muted lane; `docs/diff.md` and the engine's `docs/editBuilder.md` hold why.

use super::val::{b, f, list, s};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

/// A muted track that sends feeds its bus INSTEAD of the mix.
pub fn feeds_bus_only(t: &Value) -> bool {
    b(t, "mute", false) && list(t, "sends").iter().any(|x| b(x, "enabled", false))
}

pub struct Planned {
    pub source: usize,
    pub to: String,
    pub found: bool,
    pub routing: bool,
    pub bus: i64,
    pub first_on_bus: bool,
    pub level: f64,
}

/// Every enabled send, in document order, with its bus decided exactly as the builder wires it.
pub fn plan_sends(doc: &Value) -> Vec<Planned> {
    let tracks = list(doc, "tracks");
    let ids: BTreeSet<&str> = tracks.iter().map(|t| s(t, "id")).collect();
    let (mut plan, mut bus_for, mut routed, mut next) =
        (Vec::new(), BTreeMap::<&str, i64>::new(), BTreeSet::new(), 1);
    for (i, t) in tracks.iter().enumerate() {
        for send in list(t, "sends") {
            if !b(send, "enabled", false) {
                continue;
            }
            let to = s(send, "to");
            let mut p = Planned {
                source: i,
                to: to.to_owned(),
                found: ids.contains(to),
                routing: false,
                bus: 0,
                first_on_bus: false,
                level: f(send, "level"),
            };
            if p.found {
                // The first destination of a bus-only track is its routing; the rest are sends.
                if feeds_bus_only(t) && routed.insert(i) {
                    p.routing = true;
                } else if let Some(bus) = bus_for.get(to) {
                    p.bus = *bus;
                } else {
                    p.first_on_bus = true;
                    p.bus = next;
                    bus_for.insert(to, next);
                    next += 1;
                }
            }
            plan.push(p);
        }
    }
    plan
}

/// Everything the plan decides except the levels: two songs with one signature are wired identically.
pub fn routing_signature(doc: &Value) -> String {
    let tracks = list(doc, "tracks");
    plan_sends(doc)
        .iter()
        .map(|p| {
            format!(
                "{}{}{}{}#{};",
                s(&tracks[p.source], "id"),
                if p.routing { "=>" } else { "->" },
                p.to,
                if p.found { "" } else { "?" },
                p.bus
            )
        })
        .collect()
}

/// The `sendPlan` array the engine reads: the plan as plain data, one entry per enabled send.
pub fn plan_json(doc: &Value) -> Value {
    Value::Array(
        plan_sends(doc)
            .into_iter()
            .map(|p| {
                json!({"source": p.source, "to": p.to, "found": p.found, "routing": p.routing,
                       "bus": p.bus, "firstOnBus": p.first_on_bus, "level": p.level})
            })
            .collect(),
    )
}
