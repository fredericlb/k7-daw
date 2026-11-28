//! hash.rs — the sha256 and length a binary's blob ref names.
//! What a reader gets wrong: a large file is read in chunks, so a long take is never held whole.

use std::io::{self, ErrorKind, Read};

use k7_replica::blob::BlobId;
use sha2::{Digest, Sha256};

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The sha256 and length of a file, read in chunks.
pub fn sha256_file(abs: &str) -> io::Result<BlobId> {
    let mut f = std::fs::File::open(abs)?;
    let mut buf = vec![0u8; 1 << 20];
    let mut sha = Sha256::new();
    let mut size = 0u64;
    loop {
        let n = match f.read(&mut buf) {
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            r => r?,
        };
        if n == 0 {
            break;
        }
        sha.update(&buf[..n]);
        size += n as u64;
    }
    Ok(BlobId {
        hash: hex(&sha.finalize()),
        size: size as f64,
    })
}

pub fn sha256_bytes(buf: &[u8]) -> BlobId {
    BlobId {
        hash: hex(&Sha256::digest(buf)),
        size: buf.len() as f64,
    }
}
