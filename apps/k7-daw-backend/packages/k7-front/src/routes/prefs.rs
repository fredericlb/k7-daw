//! prefs.rs — `/api/preferences`: one JSON file per subject, written whole, refused when it would be stored
//! short (a key the schema drops would lose the person's data). Only a MISSING file reads as `{}`.

use std::io::ErrorKind;
use std::path::Path;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::extract::{Request, State};
use axum::response::{IntoResponse, Response};
use hyper::StatusCode;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use crate::AppState;
use crate::atomic::write_atomic;
use crate::session::{LOCAL_SUB, holds};
use crate::web::{error, read_json};

/// The filename for a subject: a readable slug AND a hash.
pub fn file_for(sub: &str) -> String {
    let slug: String = sub
        .encode_utf16()
        .map(|u| match char::from_u32(u32::from(u)) {
            Some(c) if c.is_ascii_alphanumeric() || c == '_' || c == '-' => c,
            _ => '_',
        })
        .take(40)
        .collect();
    let hash = Sha256::digest(sub.as_bytes());
    let hex: String = hash.iter().take(6).map(|b| format!("{b:02x}")).collect();
    format!("{slug}-{hex}.json")
}

/// The stored document (`None`: never saved); `Err` is the sentence for an unusable file, naming it as `what`.
pub(crate) fn stored(dir: &Path, name: &str, what: &str) -> Result<Option<Value>, String> {
    let path = dir.join(name);
    let bytes = match std::fs::read(&path) {
        Ok(b) => b,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("the {what} could not be read: {e}")),
    };
    match serde_json::from_slice::<Value>(&bytes) {
        Ok(v @ Value::Object(_)) => Ok(Some(v)),
        // A damaged file is moved aside rather than overwritten, so the next read starts fresh and nothing is lost.
        _ => {
            let millis = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_millis());
            let aside = format!("{name}.corrupt-{millis}");
            Err(match std::fs::rename(&path, dir.join(&aside)) {
                Ok(()) => format!("the {what} file was damaged; it is kept as {aside}"),
                Err(e) => format!("the {what} file is damaged and could not be moved: {e}"),
            })
        }
    }
}

/// GET: the stored document, `{}` for a subject who never saved.
pub async fn get(State(state): State<Arc<AppState>>, req: Request) -> Response {
    if !holds(req.headers(), &state.settings) {
        return error(StatusCode::UNAUTHORIZED, "unauthenticated");
    }
    match stored(
        &state.settings.prefs_dir,
        &file_for(LOCAL_SUB),
        "preferences",
    ) {
        Ok(doc) => axum::Json(doc.unwrap_or_else(|| Value::Object(Map::new()))).into_response(),
        Err(message) => error(StatusCode::INTERNAL_SERVER_ERROR, &message),
    }
}

/// PUT: the whole document, validated against the backend's schema, then written beside and renamed.
pub async fn put(State(state): State<Arc<AppState>>, req: Request) -> Response {
    let signed = holds(req.headers(), &state.settings);
    // Parsed before the session is checked, as the backend's shared parser runs ahead of every guard.
    let sent = match read_json(req).await {
        Ok((_, v)) => v,
        Err(r) => return r,
    };
    if !signed {
        return error(StatusCode::UNAUTHORIZED, "unauthenticated");
    }
    let kept = match crate::prefs_schema::parse(&sent) {
        Ok(k) => k,
        Err(issues) => return error(StatusCode::BAD_REQUEST, &issues),
    };
    let dropped: Vec<&str> = sent
        .as_object()
        .map(|o| {
            o.keys()
                .filter(|k| {
                    !kept.contains_key(*k) && !crate::prefs_schema::RETIRED.contains(&k.as_str())
                })
                .map(String::as_str)
                .collect()
        })
        .unwrap_or_default();
    if !dropped.is_empty() {
        let message = format!(
            "this service does not store {} — declare it in its preferences schema",
            dropped.join(", ")
        );
        return error(StatusCode::BAD_REQUEST, &message);
    }
    // A write never lands on a file that could not be read: a damaged one has just been moved aside.
    if let Err(message) = stored(
        &state.settings.prefs_dir,
        &file_for(LOCAL_SUB),
        "preferences",
    ) {
        return error(StatusCode::INTERNAL_SERVER_ERROR, &message);
    }
    if write_atomic(
        &state.settings.prefs_dir,
        &file_for(LOCAL_SUB),
        &pretty(&Value::Object(kept)),
    )
    .is_err()
    {
        let message =
            "the preference was applied but could not be stored — it will not outlive this session";
        return error(StatusCode::INTERNAL_SERVER_ERROR, message);
    }
    axum::Json(serde_json::json!({ "ok": true })).into_response()
}

/// `JSON.stringify(value, null, 2)` and a newline.
pub fn pretty(value: &Value) -> String {
    let mut text = serde_json::to_string_pretty(&crate::prefs_schema::js_numbers(value))
        .unwrap_or_else(|_| "{}".into());
    text.push('\n');
    text
}
