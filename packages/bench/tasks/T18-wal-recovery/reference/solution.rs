use std::collections::HashMap;

fn fnv1a_32(data: &[u8]) -> u32 {
    let mut h: u32 = 2166136261;
    for &b in data {
        h = (h ^ (b as u32)).wrapping_mul(16777619);
    }
    h
}

fn append_frame(log: &mut Vec<u8>, op: u8, key: &str, val: &str) {
    let mut payload = Vec::with_capacity(5 + key.len() + val.len());
    payload.push(op);
    payload.extend_from_slice(&(key.len() as u16).to_le_bytes());
    payload.extend_from_slice(&(val.len() as u16).to_le_bytes());
    payload.extend_from_slice(key.as_bytes());
    payload.extend_from_slice(val.as_bytes());
    let crc = fnv1a_32(&payload);
    log.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    log.extend_from_slice(&crc.to_le_bytes());
    log.extend_from_slice(&payload);
}

pub fn append_set(log: &mut Vec<u8>, key: &str, val: &str) {
    append_frame(log, 1, key, val);
}

pub fn append_del(log: &mut Vec<u8>, key: &str) {
    append_frame(log, 2, key, "");
}

pub fn replay_wal(raw: &[u8]) -> HashMap<String, String> {
    let mut state = HashMap::new();
    let mut off = 0usize;
    while off + 8 <= raw.len() {
        let plen = u32::from_le_bytes(raw[off..off + 4].try_into().unwrap()) as usize;
        let want_crc = u32::from_le_bytes(raw[off + 4..off + 8].try_into().unwrap());
        if plen < 5 || off + 8 + plen > raw.len() {
            break;
        }
        let payload = &raw[off + 8..off + 8 + plen];
        if fnv1a_32(payload) != want_crc {
            break;
        }
        let op = payload[0];
        let klen = u16::from_le_bytes(payload[1..3].try_into().unwrap()) as usize;
        let vlen = u16::from_le_bytes(payload[3..5].try_into().unwrap()) as usize;
        if 5 + klen + vlen != plen {
            break;
        }
        let Ok(key) = std::str::from_utf8(&payload[5..5 + klen]) else { break };
        if op == 1 {
            let Ok(val) = std::str::from_utf8(&payload[5 + klen..plen]) else { break };
            state.insert(key.to_string(), val.to_string());
        } else if op == 2 && vlen == 0 {
            state.remove(key);
        } else {
            break;
        }
        off += 8 + plen;
    }
    state
}
