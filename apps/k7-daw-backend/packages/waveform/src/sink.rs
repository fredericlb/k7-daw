// sink.rs — where an encoder's bytes go: written at a position, since every container here goes back to patch its head.

use std::io::{Seek, SeekFrom, Write};

pub trait Sink {
    fn write_at(&mut self, pos: u64, bytes: &[u8]) -> Result<(), String>;
}

impl Sink for std::fs::File {
    fn write_at(&mut self, pos: u64, bytes: &[u8]) -> Result<(), String> {
        self.seek(SeekFrom::Start(pos))
            .and_then(|_| self.write_all(bytes))
            .map_err(|e| format!("cannot write the file: {e}"))
    }
}

/// A file held in memory, for the tests.
impl Sink for Vec<u8> {
    fn write_at(&mut self, pos: u64, bytes: &[u8]) -> Result<(), String> {
        let at = pos as usize;
        if self.len() < at + bytes.len() {
            self.resize(at + bytes.len(), 0);
        }
        self[at..at + bytes.len()].copy_from_slice(bytes);
        Ok(())
    }
}
