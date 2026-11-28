//! k7-replica — what a capture's batches are made of: the ops and the blob refs (`docs/files/replica.md`),
//! with the k7x half behind `K7x`.
//! What a reader gets wrong: no replica lives here; the name is the crate's, not what it does.

pub mod blob;
pub mod ops;
