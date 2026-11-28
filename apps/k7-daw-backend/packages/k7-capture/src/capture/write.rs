//! write.rs — a file a pull or a restore lands in the workspace, learned before the watcher reports it.
//! What a reader gets wrong: the ledger takes the file only AFTER it landed (2133), so a write that fails changes nothing.

use std::io::{self, ErrorKind};

use super::LiveCapture;

impl LiveCapture {
    /// A file brought whole from elsewhere (`None` removes it): written, then learned, so it is never reported as an edit.
    pub fn land(&mut self, file: &str, bytes: Option<&[u8]>) -> io::Result<()> {
        let abs = std::path::PathBuf::from(self.write_path_of(file)?);
        match bytes {
            None => match std::fs::remove_file(&abs) {
                Err(e) if e.kind() != ErrorKind::NotFound => return Err(e),
                _ => {}
            },
            Some(b) => {
                if let Some(dir) = abs.parent() {
                    std::fs::create_dir_all(dir)?;
                }
                k7_sync::fsx::write_bytes_atomic(&abs, b)?;
            }
        }
        self.last_active = self.now();
        self.learn(file);
        self.publish(file);
        Ok(())
    }
}
