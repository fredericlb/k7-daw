//! val.rs — reads of the validated document's JSON by key, absent as the C++ model's default: the diff compares
//! documents the parse wrote whole, and the empty baseline is a document with nothing in it.
//! What a reader gets wrong: numbers compare by their `f64`, since `1` and `1.0` are one value to the C++ model.

use serde_json::Value;

const NONE: &[Value] = &[];

pub fn s<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

pub fn f(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}

pub fn i(v: &Value, key: &str) -> i64 {
    let n = v.get(key);
    n.and_then(Value::as_i64)
        .or_else(|| n.and_then(Value::as_f64).map(|x| x as i64))
        .unwrap_or(0)
}

pub fn b(v: &Value, key: &str, default: bool) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(default)
}

pub fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key)
        .and_then(Value::as_array)
        .map_or(NONE, Vec::as_slice)
}

/// The same value: objects by their keys, numbers by their `f64`.
pub fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q))
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len() && x.iter().all(|(k, p)| y.get(k).is_some_and(|q| same(p, q)))
        }
        _ => a == b,
    }
}

/// `key` of both, the same.
pub fn same_at(a: &Value, b: &Value, key: &str) -> bool {
    match (a.get(key), b.get(key)) {
        (Some(x), Some(y)) => same(x, y),
        (None, None) => true,
        _ => false,
    }
}
