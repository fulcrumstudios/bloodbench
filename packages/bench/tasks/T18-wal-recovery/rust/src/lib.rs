use std::collections::HashMap;

pub fn append_set(_log: &mut Vec<u8>, _key: &str, _val: &str) {}
pub fn append_del(_log: &mut Vec<u8>, _key: &str) {}
pub fn replay_wal(_raw: &[u8]) -> HashMap<String, String> {
    HashMap::new()
}
