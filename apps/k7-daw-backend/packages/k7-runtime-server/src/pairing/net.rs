//! net.rs — what an address or an origin says about a peer: the machine itself, its own network, a page
//! the engine may serve: the fronts it is listed at, and no other site nor port. Pure functions, ported from Pairing.cpp's free functions with its tests.
//! What a reader gets wrong: relayed traffic reaches the engine from loopback, so "local" is the peer
//! address alone (`docs/pairing.md`).

/// A peer address the machine itself owns: 127.0.0.0/8, ::1, and the v4-mapped form of either.
pub fn is_loopback(ip: &str) -> bool {
    let v = ip.strip_prefix("::ffff:").unwrap_or(ip);
    v == "::1" || v == "localhost" || v.starts_with("127.")
}

/// A peer on the machine's own network: 10/8, 172.16/12, 192.168/16, 169.254/16, fc00::/7, fe80::/10.
pub fn is_private(ip: &str) -> bool {
    let v = ip.strip_prefix("::ffff:").unwrap_or(ip);
    if let Some([a, b]) = dotted_quad(v) {
        return a == 10
            || (a == 172 && (16..=31).contains(&b))
            || (a == 192 && b == 168)
            || (a == 169 && b == 254);
    }
    if !v.contains(':') || v.len() < 4 {
        return false;
    }
    let h: Vec<u8> = v.bytes().take(4).map(|c| c.to_ascii_lowercase()).collect();
    // fc00::/7 is the unique-local range, fe80::/10 the link-local one.
    h[0] == b'f'
        && (h[1] == b'c' || h[1] == b'd' || (h[1] == b'e' && (b'8'..=b'b').contains(&h[2])))
}

/// `a.b.c.d` with every part 0..=255, as the first two parts; None for any other text.
fn dotted_quad(v: &str) -> Option<[u32; 2]> {
    let parts: Vec<&str> = v.split('.').collect();
    if parts.len() != 4 {
        return None;
    }
    let mut n = [0u32; 4];
    for (slot, p) in n.iter_mut().zip(&parts) {
        if p.is_empty() || p.len() > 3 || !p.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        *slot = p.parse().ok()?;
        if *slot > 255 {
            return None;
        }
    }
    Some([n[0], n[1]])
}

/// Two secrets compared in a time that does not depend on where they first differ.
pub fn same_key(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.bytes().zip(b.bytes()).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// `origin` lower-cased and without a trailing slash, the one spelling both sides are compared in.
fn normal_origin(origin: &str) -> String {
    origin
        .to_ascii_lowercase()
        .trim_end_matches('/')
        .to_string()
}

/// A loopback page's `(scheme, port)`, `localhost`, `127.0.0.1` and `[::1]` being one machine; None for any other origin.
fn loopback_page(o: &str) -> Option<(&str, &str)> {
    let (scheme, rest) = o.split_once("://")?;
    if scheme != "http" && scheme != "https" {
        return None;
    }
    let bracketed = rest.starts_with('[');
    let port_at = rest
        .rfind(':')
        .filter(|&i| !bracketed || rest.find(']').is_some_and(|c| i > c));
    let (host, port) = match port_at {
        Some(i) => (&rest[..i], &rest[i + 1..]),
        None => (rest, if scheme == "https" { "443" } else { "80" }),
    };
    if port.is_empty() || !port.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    matches!(host, "127.0.0.1" | "localhost" | "[::1]").then_some((scheme, port))
}

/// Whether a socket whose handshake carries `Origin: origin` may be served: one of `extra`, or the same loopback
/// page under another of the machine's names (`docs/pairing.md`).
pub fn origin_allowed(origin: &str, extra: &[String]) -> bool {
    let o = normal_origin(origin);
    let Some((scheme, _)) = o.split_once("://") else {
        return false;
    };
    // A browser never sends a ws: origin, so this is a native client.
    if scheme == "ws" || scheme == "wss" {
        return true;
    }
    if extra.iter().any(|e| normal_origin(e) == o) {
        return true;
    }
    let Some(page) = loopback_page(&o) else {
        return false;
    };
    extra
        .iter()
        .any(|e| loopback_page(&normal_origin(e)) == Some(page))
}

/// `STUDIO_ENGINE_ALLOWED_ORIGINS`: comma-separated origins, trimmed, lower-cased, a trailing slash dropped.
pub fn parse_origins(list: &str) -> Vec<String> {
    list.split(',')
        .map(|one| normal_origin(one.trim_matches(|c| c == ' ' || c == '\t')))
        .filter(|o| !o.is_empty())
        .collect()
}
