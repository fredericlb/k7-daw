//! protocol.rs — the log's version, the op kinds this build applies and those it only skips.
//! What a reader gets wrong: a retired kind is skipped on read, an unknown one asks for an update.

use serde_json::Value;

/// The version stamped on every log entry and saved room state written here.
pub const LOG_V: f64 = 1.0;

/// Every op kind this build applies.
pub const OP_KINDS: [&str; 3] = ["k7x", "text", "remove"];
/// Op kinds only an older k7 sent, never applied here.
pub const RETIRED_OP_KINDS: [&str; 1] = ["yaml"];

pub fn is_known_op_kind(kind: Option<&Value>) -> bool {
    kind.and_then(Value::as_str)
        .is_some_and(|k| OP_KINDS.contains(&k))
}

pub fn is_retired(kind: Option<&Value>) -> bool {
    kind.and_then(Value::as_str)
        .is_some_and(|k| RETIRED_OP_KINDS.contains(&k))
}

/// `String(v)` of a JSON value, `undefined` for an absent one.
pub fn js_string(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => k7_js::number::to_string(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| match x {
                Value::Null => String::new(),
                x => js_string(Some(x)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}
