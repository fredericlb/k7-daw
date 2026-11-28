//! landing.rs — how a file a pull fetched reaches the disk: through the workspace's capture when it
//! has one, so its ledger learns the file before the capture can see it as an edit, and straight to the disk when it has none.
//! What a reader gets wrong: the capture's worker does the write, so the ledger entry and the file never disagree for a sweep.

use std::future::Future;
use std::io;
use std::path::Path;
use std::pin::Pin;
use std::sync::Arc;

use hyper::body::Bytes;

/// `None` when no capture holds the root: the caller writes the disk itself.
pub type LandFuture = Pin<Box<dyn Future<Output = Option<io::Result<()>>> + Send>>;

/// (root, path, bytes or `None` to remove) handed to the workspace's capture.
pub type Land = Arc<dyn Fn(String, String, Option<Bytes>) -> LandFuture + Send + Sync>;

pub async fn land(
    through: Option<&Land>,
    root: &Path,
    rel: &str,
    bytes: Option<Bytes>,
) -> io::Result<()> {
    let back = bytes.clone();
    if let Some(l) = through
        && let Some(done) = l(root.display().to_string(), rel.to_string(), bytes).await
    {
        return done;
    }
    let abs = root.join(rel);
    match back {
        None => match tokio::fs::remove_file(&abs).await {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        },
        Some(b) => {
            if let Some(dir) = abs.parent() {
                tokio::fs::create_dir_all(dir).await?;
            }
            tokio::task::spawn_blocking(move || k7_sync::fsx::write_bytes_atomic(&abs, &b))
                .await
                .map_err(io::Error::other)?
        }
    }
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn a_landing_has_a_temp_of_its_own_that_nothing_left_behind_can_block() {
        let root = std::env::temp_dir().join(format!("k7-capture-landing-{}", std::process::id()));
        // What a crash left under the name every landing of this file once shared.
        std::fs::create_dir_all(root.join(".a.wav.k7-part")).unwrap();
        super::land(
            None,
            &root,
            "a.wav",
            Some(hyper::body::Bytes::from_static(b"RIFF")),
        )
        .await
        .unwrap();
        assert_eq!(std::fs::read(root.join("a.wav")).unwrap(), b"RIFF");
        std::fs::remove_dir_all(&root).unwrap();
    }
}
