//! The routes the front owns, against a backend that is not there: what Rust answers, and what it hands on.

use std::net::SocketAddr;
use std::path::PathBuf;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

struct Front {
    addr: SocketAddr,
    prefs: PathBuf,
}

async fn front(name: &str, extra: &[(&str, &str)]) -> Front {
    let root = std::env::temp_dir().join(format!("k7-front-routes-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let mut env: std::collections::BTreeMap<String, String> = [
        ("K7_SESSION_TOKEN", crate::http_support::TOKEN),
        ("STUDIO_PREFS_DIR", root.join("prefs").to_str().unwrap()),
        ("STUDIO_AUTH_DIR", root.join("auth").to_str().unwrap()),
    ]
    .iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect();
    for (k, v) in extra {
        if v.is_empty() {
            env.remove(*k);
        } else {
            env.insert(k.to_string(), v.to_string());
        }
    }
    let config = k7_front::Config {
        listen: "127.0.0.1:0".parse().unwrap(),
        secret: "s".into(),
        trust_hops: 0,
        env,
    };
    let (tx, rx) = tokio::sync::oneshot::channel();
    tokio::spawn(k7_front::serve(config, std::future::pending(), move |a| {
        tx.send(a).unwrap()
    }));
    Front {
        addr: rx.await.unwrap(),
        prefs: root.join("prefs"),
    }
}

fn cookie() -> String {
    crate::http_support::cookie()
}

async fn send(addr: SocketAddr, raw: String) -> String {
    let mut s = TcpStream::connect(addr).await.unwrap();
    s.write_all(raw.as_bytes()).await.unwrap();
    let mut out = String::new();
    s.read_to_string(&mut out).await.unwrap();
    out
}

fn request(method: &str, path: &str, headers: &[String], body: &str) -> String {
    let mut r = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nContent-Length: {}\r\n",
        body.len()
    );
    for h in headers {
        r.push_str(h);
        r.push_str("\r\n");
    }
    format!("{r}\r\n{body}")
}

#[tokio::test]
async fn health_answers_with_the_backend_version() {
    let f = front("health", &[]).await;
    let out = send(f.addr, request("GET", "/api/health", &[], "")).await;
    assert!(out.starts_with("HTTP/1.1 200"), "{out}");
    assert!(
        out.contains(&format!("\"version\":\"{}\"", env!("K7_VERSION"))),
        "{out}"
    );
    assert!(
        out.to_ascii_lowercase()
            .contains("x-content-type-options: nosniff"),
        "{out}"
    );
}

#[tokio::test]
async fn preferences_round_trip_into_the_backends_file() {
    let f = front("prefs", &[]).await;
    let c = format!("Cookie: {}", cookie());
    let json = "Content-Type: application/json".to_string();
    assert!(
        send(f.addr, request("GET", "/api/preferences", &[], ""))
            .await
            .starts_with("HTTP/1.1 401")
    );
    let empty = send(
        f.addr,
        request("GET", "/api/preferences", std::slice::from_ref(&c), ""),
    )
    .await;
    assert!(
        empty.starts_with("HTTP/1.1 200") && empty.ends_with("{}"),
        "{empty}"
    );
    let body = r#"{"favorites":["x"],"engineId":"e","commands":{"k":{"order":2.0,"junk":1}}}"#;
    let put = send(
        f.addr,
        request("PUT", "/api/preferences", &[c.clone(), json.clone()], body),
    )
    .await;
    assert!(put.ends_with(r#"{"ok":true}"#), "{put}");
    let file = std::fs::read_to_string(f.prefs.join("dev-user-2aed2fcc28e7.json")).unwrap();
    assert_eq!(
        file,
        "{\n  \"engineId\": \"e\",\n  \"commands\": {\n    \"k\": {\n      \"order\": 2\n    }\n  },\n  \"favorites\": [\n    \"x\"\n  ]\n}\n"
    );
    let refused = send(
        f.addr,
        request(
            "PUT",
            "/api/preferences",
            &[c.clone(), json.clone()],
            r#"{"theme":"dark"}"#,
        ),
    )
    .await;
    assert!(
        refused.starts_with("HTTP/1.1 400") && refused.contains("does not store theme"),
        "{refused}"
    );
    let wrong = send(
        f.addr,
        request("PUT", "/api/preferences", &[c, json], r#"{"engineId":3}"#),
    )
    .await;
    assert!(wrong.starts_with("HTTP/1.1 400"), "{wrong}");
}

#[tokio::test]
async fn a_damaged_preferences_file_is_kept_aside_and_only_a_missing_one_reads_empty() {
    let f = front("prefs-damaged", &[]).await;
    let c = format!("Cookie: {}", cookie());
    let json = "Content-Type: application/json".to_string();
    let get = || request("GET", "/api/preferences", std::slice::from_ref(&c), "");
    let put = || {
        let headers = [c.clone(), json.clone()];
        request("PUT", "/api/preferences", &headers, r#"{"engineId":"new"}"#)
    };
    let file = f.prefs.join("dev-user-2aed2fcc28e7.json");
    let asides = || {
        std::fs::read_dir(&f.prefs)
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| p.to_string_lossy().contains(".json.corrupt-"))
            .map(|p| std::fs::read_to_string(p).unwrap())
            .collect::<Vec<_>>()
    };
    std::fs::create_dir_all(&f.prefs).unwrap();
    std::fs::write(&file, "{\"engineId\": ").unwrap();
    let read = send(f.addr, get()).await;
    assert!(
        read.starts_with("HTTP/1.1 500") && read.contains("damaged"),
        "{read}"
    );
    assert_eq!(asides(), ["{\"engineId\": "]);
    let again = send(f.addr, get()).await;
    assert!(again.ends_with("{}"), "{again}");

    // A write with no read before it keeps the damaged bytes too.
    std::fs::write(&file, "[1]").unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    let refused = send(f.addr, put()).await;
    assert!(refused.starts_with("HTTP/1.1 500"), "{refused}");
    assert!(asides().contains(&"[1]".to_string()), "{:?}", asides());
    assert!(send(f.addr, put()).await.ends_with(r#"{"ok":true}"#));

    // A path that is there and cannot be read is neither empty nor replaced.
    std::fs::remove_file(&file).unwrap();
    std::fs::create_dir(&file).unwrap();
    let unreadable = send(f.addr, get()).await;
    assert!(unreadable.starts_with("HTTP/1.1 500"), "{unreadable}");
    assert!(send(f.addr, put()).await.starts_with("HTTP/1.1 500"));
    assert!(file.is_dir());
}

#[tokio::test]
async fn a_cross_site_write_is_refused_and_a_preflight_answered() {
    let f = front("cors", &[]).await;
    let c = format!("Cookie: {}", cookie());
    let evil = send(
        f.addr,
        request(
            "PUT",
            "/api/preferences",
            &[c, "Origin: https://evil.example".into()],
            "{}",
        ),
    )
    .await;
    assert!(
        evil.starts_with("HTTP/1.1 403") && evil.contains("cross-site request refused"),
        "{evil}"
    );
    let pre = send(
        f.addr,
        request(
            "OPTIONS",
            "/api/preferences",
            &["Origin: http://localhost".into()],
            "",
        ),
    )
    .await;
    assert!(pre.starts_with("HTTP/1.1 204"), "{pre}");
    assert!(
        pre.to_ascii_lowercase()
            .contains("access-control-allow-origin: http://localhost"),
        "{pre}"
    );
    // Another server of this machine is another site: no credentials are lent to it.
    let other = send(
        f.addr,
        request(
            "OPTIONS",
            "/api/preferences",
            &["Origin: http://127.0.0.1:5173".into()],
            "",
        ),
    )
    .await;
    assert!(
        !other
            .to_ascii_lowercase()
            .contains("access-control-allow-origin"),
        "{other}"
    );
}

#[tokio::test]
async fn what_the_front_cannot_answer_ends_in_the_last_routes() {
    let f = front("methods", &[]).await;
    let post = send(f.addr, request("POST", "/api/preferences", &[], "")).await;
    assert!(
        post.starts_with("HTTP/1.1 401"),
        "a method the front does not own meets the `/api` guard: {post}"
    );
}

#[tokio::test]
async fn a_device_answers_its_own_machine_only() {
    let f = front("device", &[("STUDIO_LOCAL_USER", "1")]).await;
    let foreign = send(
        f.addr,
        request("GET", "/api/health", &[], "").replace("Host: 127.0.0.1", "Host: rebound.example"),
    )
    .await;
    assert!(foreign.starts_with("HTTP/1.1 403"), "{foreign}");
    let c = format!("Cookie: {}", cookie());
    let own = send(f.addr, request("GET", "/api/preferences", &[c], "")).await;
    assert!(
        own.starts_with("HTTP/1.1 200"),
        "the local user's session: {own}"
    );
}
