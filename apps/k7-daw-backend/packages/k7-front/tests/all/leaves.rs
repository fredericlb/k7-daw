//! The leaves the front owns — the AI settings — against a backend that is not there: what Rust answers,
//! and what it hands on (a 502 here).

use std::net::SocketAddr;
use std::path::PathBuf;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

struct Front {
    addr: SocketAddr,
    root: PathBuf,
}

async fn front(name: &str, extra: &[(&str, &str)]) -> Front {
    let root = std::env::temp_dir().join(format!("k7-front-leaves-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let mut env: std::collections::BTreeMap<String, String> = [
        ("K7_SESSION_TOKEN", crate::http_support::TOKEN.to_string()),
        ("STUDIO_PREFS_DIR", root.join("prefs").display().to_string()),
        ("STUDIO_AUTH_DIR", root.join("auth").display().to_string()),
        (
            "STUDIO_MEDIATEK",
            root.join("mediatek").display().to_string(),
        ),
    ]
    .iter()
    .map(|(k, v)| (k.to_string(), v.clone()))
    .collect();
    for (k, v) in extra {
        env.insert(k.to_string(), v.to_string());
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
        root,
    }
}

fn cookie() -> String {
    format!("Cookie: {}", crate::http_support::cookie())
}

/// Status, headers lowercased, and the body.
async fn call(
    addr: SocketAddr,
    method: &str,
    path: &str,
    headers: &[String],
    body: &str,
) -> (u16, String, String) {
    let mut r = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nContent-Length: {}\r\n",
        body.len()
    );
    for h in headers {
        r.push_str(h);
        r.push_str("\r\n");
    }
    r.push_str("\r\n");
    r.push_str(body);
    let mut s = TcpStream::connect(addr).await.unwrap();
    s.write_all(r.as_bytes()).await.unwrap();
    let mut out = String::new();
    s.read_to_string(&mut out).await.unwrap();
    let (head, body) = out.split_once("\r\n\r\n").unwrap();
    (
        head[9..12].parse().unwrap(),
        head.to_ascii_lowercase(),
        body.to_string(),
    )
}

fn json_type() -> String {
    "Content-Type: application/json".into()
}

#[tokio::test]
async fn ai_settings_keep_the_key_and_show_only_its_hint() {
    let f = front("ai", &[]).await;
    let c = cookie();
    assert_eq!(
        call(f.addr, "GET", "/api/ai/settings", &[], "").await.0,
        401
    );
    let (s, _, b) = call(
        f.addr,
        "GET",
        "/api/ai/organize",
        std::slice::from_ref(&c),
        "",
    )
    .await;
    assert_eq!((s, b.as_str()), (200, r#"{"enabled":false,"model":null}"#));
    let put = r#"{"apiKey":"  sk-ant-api03-secret-wxyz ","model":"claude-sonnet-4-5"}"#;
    let (s, _, b) = call(
        f.addr,
        "PUT",
        "/api/ai/settings",
        &[c.clone(), json_type()],
        put,
    )
    .await;
    assert_eq!(s, 200, "{b}");
    assert_eq!(
        b,
        r#"{"model":"claude-sonnet-4-5","defaultModel":"claude-opus-5","keyHint":"sk-ant-…wxyz"}"#
    );
    let files: Vec<_> = std::fs::read_dir(f.root.join("prefs").join("ai"))
        .unwrap()
        .collect();
    let file = std::fs::read_to_string(files[0].as_ref().unwrap().path()).unwrap();
    assert_eq!(
        file,
        "{\n  \"apiKey\": \"sk-ant-api03-secret-wxyz\",\n  \"model\": \"claude-sonnet-4-5\"\n}\n"
    );
    let (_, _, b) = call(
        f.addr,
        "GET",
        "/api/ai/organize",
        std::slice::from_ref(&c),
        "",
    )
    .await;
    assert_eq!(b, r#"{"enabled":true,"model":"claude-sonnet-4-5"}"#);
    let (s, _, b) = call(
        f.addr,
        "PUT",
        "/api/ai/settings",
        &[c.clone(), json_type()],
        r#"{"model":null}"#,
    )
    .await;
    assert_eq!(
        (s, b.as_str()),
        (
            200,
            r#"{"model":null,"defaultModel":"claude-opus-5","keyHint":"sk-ant-…wxyz"}"#
        )
    );
    let (s, _, b) = call(
        f.addr,
        "PUT",
        "/api/ai/settings",
        &[c.clone(), json_type()],
        r#"{"foo":1}"#,
    )
    .await;
    assert_eq!(
        (s, b.as_str()),
        (400, r#"{"error":"Unrecognized key: \"foo\""}"#)
    );
    let (s, _, _) = call(
        f.addr,
        "PUT",
        "/api/ai/settings",
        &[c.clone(), json_type()],
        "5",
    )
    .await;
    assert_eq!(s, 400);
}

#[tokio::test]
async fn an_ai_settings_file_of_another_shape_is_kept_aside_and_never_overwritten() {
    let f = front("ai-damaged", &[]).await;
    let c = cookie();
    let dir = f.root.join("prefs").join("ai");
    let put = r#"{"model":"claude-sonnet-4-5"}"#;
    let headers = [c.clone(), json_type()];
    let (s, _, b) = call(f.addr, "PUT", "/api/ai/settings", &headers, put).await;
    assert_eq!(s, 200, "{b}");
    let file = std::fs::read_dir(&dir)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    std::fs::write(&file, "[\"sk-ant-kept\"]").unwrap();
    let (s, _, b) = call(f.addr, "PUT", "/api/ai/settings", &headers, put).await;
    assert!(s == 500 && b.contains("kept as"), "{s} {b}");
    let asides: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.to_string_lossy().contains(".json.corrupt-"))
        .map(|p| std::fs::read_to_string(p).unwrap())
        .collect();
    assert_eq!(asides, ["[\"sk-ant-kept\"]"]);
    let (s, _, b) = call(f.addr, "PUT", "/api/ai/settings", &headers, put).await;
    assert_eq!(s, 200, "{b}");
}
