//! auth.rs — `GET /auth/me` and `GET /auth/launch`, where a page is handed its token: a request that holds it is told
//! who it is; one that does not is given it by `/auth/me`, or, when the host set a launch secret, by a signed launch
//! link alone, so another process of the machine cannot take it (`docs/sessions.md`).

use std::sync::Arc;

use axum::Json;
use axum::extract::{Request, State};
use axum::response::{IntoResponse, Response};
use hyper::StatusCode;
use hyper::header::{CACHE_CONTROL, HeaderValue, LOCATION, SET_COOKIE};
use serde_json::json;

use crate::AppState;
use crate::session::{LOCAL_EMAIL, grant, holds, local_user};
use crate::web::error;

pub async fn me(State(state): State<Arc<AppState>>, req: Request) -> Response {
    let fetch_site = req
        .headers()
        .get("sec-fetch-site")
        .and_then(|v| v.to_str().ok());
    if fetch_site == Some("cross-site") {
        return error(StatusCode::FORBIDDEN, "cross-site request refused");
    }
    let held = holds(req.headers(), &state.settings);
    // The account's files start now, so they are warm by the time the page asks.
    if let Some(f) = state.files.clone().filter(|f| f.owned()) {
        tokio::spawn(async move { f.hub.warm(LOCAL_EMAIL).await });
    }
    if !held && !state.settings.launch_secret.is_empty() {
        return error(StatusCode::UNAUTHORIZED, "open k7 from its app");
    }
    let mut response = Json(json!({ "user": local_user() })).into_response();
    let h = response.headers_mut();
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if !held {
        h.append(SET_COOKIE, grant(&state.settings));
    }
    response
}

/// `GET /auth/launch?t&n&m&next`: a link the host signed hands over the cookie and lands on `next`.
pub async fn launch(State(state): State<Arc<AppState>>, req: Request) -> Response {
    let q = req.uri().query().unwrap_or("");
    let get = |k: &str| crate::routes::files::service::body::query(q, k);
    let next = get("next");
    // A path of this front only: `//host` and `/\host` would leave it.
    let next = if next.starts_with('/') && !next.starts_with("//") && !next.contains('\\') {
        next
    } else {
        "/".to_string()
    };
    let held = holds(req.headers(), &state.settings);
    let secret = &state.settings.launch_secret;
    if !held
        && !crate::launch::accept(
            secret,
            &get("t"),
            &get("n"),
            &get("m"),
            crate::launch::now(),
        )
    {
        return error(
            StatusCode::FORBIDDEN,
            "this link is spent or not k7's: open k7 from its app",
        );
    }
    let mut response = StatusCode::SEE_OTHER.into_response();
    let h = response.headers_mut();
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if let Ok(to) = HeaderValue::from_str(&next) {
        h.insert(LOCATION, to);
    }
    if !held {
        h.append(SET_COOKIE, grant(&state.settings));
    }
    response
}
