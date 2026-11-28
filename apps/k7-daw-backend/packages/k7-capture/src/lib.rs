//! k7-capture — the capture of a device's workspaces: the ledger of a workspace's files, the batches of what changed, and the
//! local history they are ordered in, all kept under `<home>/.sync/` (`docs/file-capture.md`).
//! What a reader gets wrong: only `NotFound` is absent; any other read error is "not now" and never a default (2102).

pub mod account;
pub mod capture;
pub mod disk;
pub mod failure;
pub mod feed;
pub mod hash;
pub mod history;
pub mod index;
pub mod landing;
pub mod ledger;
pub mod num;
pub mod registry;
pub mod source;
pub mod worker;

pub use registry::{Captures, native};
