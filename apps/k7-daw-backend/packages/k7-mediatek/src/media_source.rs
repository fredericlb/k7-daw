//! media_source.rs — a file opened in the `waveform` decoder, and the guard every decode and encode runs under.
//! What a reader gets wrong: an upload is untrusted, so a panic below is that file's error and never the caller's.

use std::any::Any;
use std::fs::File;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;

use waveform::decode::Decoder;

/// Frames per decoded block.
pub(crate) const BLOCK: usize = 1 << 16;

/// Why a file is not open: unreadable, or not a format the decoder reads.
pub(crate) enum NotOpen {
    Unreadable(std::io::Error),
    Refused(String),
}

/// `source` in a decoder, its extension as the probe's hint.
pub(crate) fn open(source: &Path) -> Result<Decoder, NotOpen> {
    let file = File::open(source).map_err(NotOpen::Unreadable)?;
    let extension = source
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    Decoder::open(Box::new(file), &extension).map_err(NotOpen::Refused)
}

/// `work` with a panic in it answered as `failed` of a message naming `file`.
pub(crate) fn isolate<T, E>(
    file: &Path,
    failed: impl FnOnce(String) -> E,
    work: impl FnOnce() -> Result<T, E>,
) -> Result<T, E> {
    catch_unwind(AssertUnwindSafe(work)).unwrap_or_else(|panic| {
        Err(failed(format!(
            "the audio decoder failed on {}: {}",
            file.display(),
            said(panic.as_ref())
        )))
    })
}

/// What a panic said, when it said it in words.
fn said(panic: &(dyn Any + Send)) -> &str {
    panic
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| panic.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("a panic")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answers_a_panic_as_the_files_own_error() {
        let file = Path::new("a.mp3");
        let fine: Result<u8, String> = isolate(file, |m| m, || Ok(1));
        assert_eq!(fine, Ok(1));
        let broke: Result<u8, String> = isolate(file, |m| m, || panic!("index {} out", 7));
        assert_eq!(
            broke,
            Err("the audio decoder failed on a.mp3: index 7 out".to_string())
        );
    }
}
