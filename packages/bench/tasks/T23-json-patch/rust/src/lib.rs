use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PatchError {
    InvalidJson,
    InvalidOp,
    KeyExists,
    KeyMissing,
}

pub fn apply_patch_json(_doc: &mut HashMap<String, String>, _patch_json: &str) -> Result<(), PatchError> {
    Err(PatchError::InvalidJson)
}
