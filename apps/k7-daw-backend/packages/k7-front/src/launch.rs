//! launch.rs — the link a device's host opens k7 on, its window or the browser: signed with the secret the host drew
//! for this launch (`K7_LAUNCH_SECRET`), good for two minutes and one use, and the one way to the session cookie
//! while that secret is set. Hosts outside Rust sign it the same way (`docs/sessions.md`, "The launch link").
//! What a reader gets wrong: the secret never leaves the host and the front; only a signature rides in the link.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use hmac::{Hmac, Mac};
use sha2::Sha256;
use subtle::ConstantTimeEq;

/// How long a link opens anything after it was signed.
pub const MAX_AGE_MS: u64 = 120_000;

/// What is signed: the time and the nonce, so a link is neither replayed nor kept.
fn signature(secret: &str, ms: u64, nonce: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("any key length");
    mac.update(format!("k7-launch:{ms}:{nonce}").as_bytes());
    mac.finalize()
        .into_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// A launch's secret, 32 random bytes as hex, which a Rust host draws once per process.
pub fn fresh_secret() -> String {
    let mut buf = [0u8; 32];
    getrandom::fill(&mut buf).expect("the OS has no random generator");
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

/// `<origin>/auth/launch?…`, which signs the page in and lands on `next` (a path of this front).
pub fn link(secret: &str, origin: &str, next: &str) -> String {
    let mut nonce = [0u8; 16];
    getrandom::fill(&mut nonce).expect("the OS has no random generator");
    let nonce: String = nonce.iter().map(|b| format!("{b:02x}")).collect();
    let ms = now_ms();
    let next: String = url::form_urlencoded::byte_serialize(next.as_bytes()).collect();
    format!(
        "{}/auth/launch?t={ms}&n={nonce}&m={}&next={next}",
        origin.trim_end_matches('/'),
        signature(secret, ms, &nonce)
    )
}

/// Nonces already spent, with when they stop mattering.
fn spent() -> &'static Mutex<HashMap<String, u64>> {
    static SPENT: OnceLock<Mutex<HashMap<String, u64>>> = OnceLock::new();
    SPENT.get_or_init(Default::default)
}

/// Whether a link's `t`, `n` and `m` were signed with `secret` within `MAX_AGE_MS` of `now`, and never used before.
pub fn accept(secret: &str, t: &str, nonce: &str, m: &str, now: u64) -> bool {
    let Ok(ms) = t.parse::<u64>() else {
        return false;
    };
    if secret.is_empty() || nonce.len() < 16 || nonce.len() > 64 || now.abs_diff(ms) > MAX_AGE_MS {
        return false;
    }
    if !bool::from(signature(secret, ms, nonce).as_bytes().ct_eq(m.as_bytes())) {
        return false;
    }
    let mut seen = spent().lock().unwrap_or_else(|p| p.into_inner());
    seen.retain(|_, until| *until > now);
    seen.insert(nonce.to_string(), now + 2 * MAX_AGE_MS)
        .is_none()
}

/// The clock `accept` reads in the route.
pub(crate) fn now() -> u64 {
    now_ms()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(link: &str) -> (String, String, String) {
        let q = link.split_once('?').unwrap().1;
        let get = |k: &str| {
            url::form_urlencoded::parse(q.as_bytes())
                .find(|(n, _)| n == k)
                .map(|(_, v)| v.into_owned())
                .unwrap()
        };
        (get("t"), get("n"), get("m"))
    }

    #[test]
    fn a_link_opens_once_within_its_two_minutes_and_for_its_secret_only() {
        let l = link("s3cret", "http://127.0.0.1:18789/", "/projects");
        assert!(l.starts_with("http://127.0.0.1:18789/auth/launch?"));
        assert!(l.ends_with("&next=%2Fprojects"));
        let (t, n, m) = parts(&l);
        let at: u64 = t.parse().unwrap();
        assert!(!accept("other", &t, &n, &m, at), "another secret");
        assert!(!accept("", &t, &n, &m, at), "no secret opens nothing");
        assert!(
            !accept("s3cret", &t, &n, &m, at + MAX_AGE_MS + 1),
            "too old"
        );
        assert!(!accept("s3cret", &t, &n, "00", at), "a bad signature");
        assert!(accept("s3cret", &t, &n, &m, at + 1000));
        assert!(!accept("s3cret", &t, &n, &m, at + 2000), "used once");
    }

    #[test]
    fn the_signature_is_what_the_phones_compute() {
        // HMAC-SHA256("key", "k7-launch:1:0123456789abcdef"), the vector the Kotlin and Swift signers are checked on.
        assert_eq!(
            signature("key", 1, "0123456789abcdef"),
            "1e75e283541e70a08329c76ae7965e8822066d7535a856438789780999190deb"
        );
    }
}
