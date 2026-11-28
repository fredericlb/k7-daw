//! confine.rs — what a device on the LAN may ask of the main device's file service: the routes a remote surface
//! calls, in the served project's workspace, and nothing else. An allow list, checked on the header, every
//! `workspace` of the query and of the body, and on what a verb run from the door asks again (`docs/lan.md`).
//! What a reader gets wrong: `GET /workspace` and `/engine/*` stay refused, since answering them moves the engine.

use hyper::Method;
use serde_json::Value;

/// The header the door sets on what it hands the file service, so the routes a verb asks again are confined too.
pub const LAN_DOOR: &str = "x-k7-lan-door";

/// The project the engine holds, which the door's file mount is confined to.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Served {
    pub workspace: String,
    pub path: String,
}

impl Served {
    /// `workspace/path`, the key presence is kept under.
    pub fn key(&self) -> String {
        format!("{}/{}", self.workspace, self.path)
    }
}

/// The routes a remote surface calls (`ExternalSurface` and what it mounts), by method and exact path.
const ALLOWED: [(&str, &str); 18] = [
    ("GET", "/revision"),
    ("GET", "/surfaces"),
    ("GET", "/project-doc"),
    ("GET", "/project-errors"),
    ("GET", "/engine-doc"),
    ("GET", "/graph"),
    ("GET", "/verb/catalogue"),
    ("GET", "/file"),
    ("GET", "/tree"),
    ("GET", "/workspace-tree"),
    ("GET", "/record/envelope"),
    ("GET", "/waveform"),
    ("GET", "/media"),
    ("PUT", "/file"),
    ("POST", "/picture"),
    ("POST", "/picture/scene"),
    ("POST", "/verb"),
    ("POST", "/verb/complete"),
];

/// What a verb run from the door may ask again beyond `ALLOWED`: the transport and reads, never a render or a rescan.
const REENTERED: [(&str, &str); 6] = [
    ("GET", "/verb-host/job"),
    ("GET", "/verb-host/plugins"),
    ("GET", "/verb-host/devices"),
    ("POST", "/verb-host/engine"),
    ("POST", "/verb-host/peak"),
    ("POST", "/verb-host/probe"),
];

fn listed(list: &[(&str, &str)], method: &Method, path: &str) -> bool {
    let m = if *method == Method::HEAD {
        "GET"
    } else {
        method.as_str()
    };
    list.iter().any(|(lm, lp)| *lm == m && *lp == path)
}

/// Every `workspace` a query and a body name, decoded, each one the served workspace.
fn names_only(workspace: &str, query: &str, body: Option<&Value>) -> bool {
    let in_query = url::form_urlencoded::parse(query.as_bytes())
        .filter(|(k, _)| k == "workspace")
        .all(|(_, v)| v == workspace);
    let in_body = match body.and_then(|b| b.get("workspace")) {
        None | Some(Value::Null) => true,
        Some(v) => v.as_str() == Some(workspace),
    };
    in_query && in_body
}

/// Why a request is refused, or None when the door lets it through to the file service.
pub fn refusal(
    method: &Method,
    path: &str,
    query: &str,
    workspace: Option<&str>,
    body: Option<&Value>,
    served: Option<&Served>,
) -> Option<&'static str> {
    let Some(served) = served else {
        return Some("no project is open on this device");
    };
    if path.contains("..") || path.contains('\\') || !path.starts_with('/') {
        return Some("not a file route");
    }
    if !listed(&ALLOWED, method, path) {
        return Some("a device on the network reaches the served project's surfaces only");
    }
    if workspace != Some(served.workspace.as_str()) || !names_only(&served.workspace, query, body) {
        return Some("outside the workspace of the project this device serves");
    }
    // A verb runs on the served project: `at` may name no other folder.
    let at = body.and_then(|b| b.get("at")).and_then(Value::as_str);
    if path == "/verb" && at.is_some_and(|a| !a.is_empty() && a != served.path) {
        return Some("outside the project this device serves");
    }
    None
}

/// Why a route a verb run from the door asks again is refused; its header is the one the door checked.
pub fn reentered_refusal(
    method: &Method,
    target: &str,
    workspace: Option<&str>,
    body: &Value,
) -> Option<&'static str> {
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    if path.contains("..") || path.contains('\\') {
        return Some("not a file route");
    }
    if path == "/verb" || !(listed(&ALLOWED, method, path) || listed(&REENTERED, method, path)) {
        return Some("a verb run from another device reaches the served project's surfaces only");
    }
    match workspace {
        Some(ws) if names_only(ws, query, Some(body)) => None,
        _ => Some("outside the workspace of the project this device serves"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn served() -> Served {
        Served {
            workspace: "band".into(),
            path: "mix.k7".into(),
        }
    }

    fn asked(method: Method, path: &str, ws: Option<&str>) -> Option<&'static str> {
        refusal(&method, path, "", ws, None, Some(&served()))
    }

    #[test]
    fn the_served_workspace_is_the_only_one_reached() {
        assert!(asked(Method::GET, "/revision", Some("band")).is_none());
        assert!(asked(Method::POST, "/verb", Some("band")).is_none());
        assert!(asked(Method::GET, "/revision", Some("other")).is_some());
        assert!(asked(Method::GET, "/revision", None).is_some());
    }

    #[test]
    fn a_route_no_surface_calls_is_refused_even_in_the_workspace() {
        for (m, p) in [
            (Method::POST, "/open"),
            (Method::GET, "/workspace"),
            (Method::POST, "/engine/project"),
            (Method::POST, "/workspaces"),
            (Method::GET, "/workspaces/surfaces"),
            (Method::POST, "/project/delete"),
            (Method::PUT, "/preferences/vim"),
            (Method::GET, "/git/status"),
            (Method::POST, "/entry/delete"),
            (Method::POST, "/rename"),
            (Method::POST, "/move"),
            (Method::POST, "/import"),
            (Method::POST, "/upload"),
            (Method::POST, "/undo"),
            (Method::POST, "/changes"),
            (Method::GET, "/history/page"),
            (Method::POST, "/history/restore"),
            (Method::POST, "/verb-host/render"),
            (Method::POST, "/verb-host/engine"),
            (Method::DELETE, "/file"),
            (Method::GET, "/export/tracks"),
        ] {
            assert!(asked(m.clone(), p, Some("band")).is_some(), "{m} {p}");
        }
        assert!(asked(Method::GET, "/project-doc", Some("band")).is_none());
        assert!(asked(Method::HEAD, "/media", Some("band")).is_none());
        assert!(asked(Method::GET, "/project-doc/x", Some("band")).is_some());
    }

    #[test]
    fn a_workspace_in_the_query_or_the_body_is_the_served_one() {
        let s = served();
        let at = |q: &str, b: Option<Value>| {
            refusal(
                &Method::GET,
                "/media",
                q,
                Some("band"),
                b.as_ref(),
                Some(&s),
            )
        };
        assert!(at("workspace=band&path=a.wav", None).is_none());
        assert!(at("workspace=other&path=a.wav", None).is_some());
        assert!(at("workspace=band&workspace=other", None).is_some());
        assert!(at("work%73pace=other", None).is_some(), "a key is decoded");
        assert!(at("", Some(json!({ "workspace": "other" }))).is_some());
        assert!(at("", Some(json!({ "workspace": 7 }))).is_some());
        assert!(at("", Some(json!({ "workspace": "band" }))).is_none());
    }

    #[test]
    fn a_verb_names_no_other_project() {
        let s = served();
        let verb = |b: Value| refusal(&Method::POST, "/verb", "", Some("band"), Some(&b), Some(&s));
        assert!(verb(json!({ "line": "play" })).is_none());
        assert!(verb(json!({ "line": "play", "at": "mix.k7" })).is_none());
        assert!(verb(json!({ "line": "play", "at": "other.k7" })).is_some());
    }

    #[test]
    fn what_a_verb_asks_again_is_confined_the_same_way() {
        let again = |m: Method, t: &str, b: Value| reentered_refusal(&m, t, Some("band"), &b);
        assert!(again(Method::POST, "/verb-host/engine", json!({ "op": "play" })).is_none());
        assert!(again(Method::GET, "/project-doc", Value::Null).is_none());
        for (m, t) in [
            (Method::POST, "/verb-host/render"),
            (Method::POST, "/verb-host/plugins/rescan"),
            (Method::POST, "/verb-host/devices/stereo"),
            (Method::POST, "/verb-host/take/save"),
            (Method::POST, "/bench/save"),
            (Method::POST, "/verb"),
            (Method::POST, "/entry/delete"),
            (Method::GET, "/history/page?workspace=band"),
        ] {
            assert!(again(m.clone(), t, Value::Null).is_some(), "{m} {t}");
        }
        assert!(again(Method::GET, "/file?workspace=other&path=a", Value::Null).is_some());
        assert!(again(Method::PUT, "/file", json!({ "workspace": "other" })).is_some());
        assert!(reentered_refusal(&Method::GET, "/file", None, &Value::Null).is_some());
    }

    #[test]
    fn nothing_is_served_nothing_is_reached() {
        assert!(refusal(&Method::GET, "/revision", "", Some("band"), None, None).is_some());
        assert!(asked(Method::GET, "/../etc", Some("band")).is_some());
    }
}
