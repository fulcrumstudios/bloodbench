use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PatchError {
    InvalidJson,
    InvalidOp,
    KeyExists,
    KeyMissing,
}

fn parse_str(b: &[u8], i: &mut usize) -> Result<String, PatchError> {
    if *i >= b.len() || b[*i] != b'"' { return Err(PatchError::InvalidJson); }
    *i += 1;
    let mut out = String::new();
    while *i < b.len() {
        let c = b[*i];
        if c == b'"' { *i += 1; return Ok(out); }
        if c == b'\\' {
            *i += 1;
            if *i >= b.len() { return Err(PatchError::InvalidJson); }
            out.push(b[*i] as char);
            *i += 1;
        } else {
            out.push(c as char);
            *i += 1;
        }
    }
    Err(PatchError::InvalidJson)
}

fn skip_ws(b: &[u8], i: &mut usize) {
    while *i < b.len() && b[*i].is_ascii_whitespace() { *i += 1; }
}

pub fn apply_patch_json(doc: &mut HashMap<String, String>, patch_json: &str) -> Result<(), PatchError> {
    let b = patch_json.as_bytes();
    let mut i = 0;
    skip_ws(b, &mut i);
    if i >= b.len() || b[i] != b'[' { return Err(PatchError::InvalidJson); }
    i += 1;
    let mut ops = Vec::new();
    loop {
        skip_ws(b, &mut i);
        if i >= b.len() { return Err(PatchError::InvalidJson); }
        if b[i] == b']' { i += 1; break; }
        if b[i] != b'{' { return Err(PatchError::InvalidJson); }
        i += 1;
        let (mut op, mut key, mut val) = (None, None, None);
        loop {
            skip_ws(b, &mut i);
            let k = parse_str(b, &mut i)?;
            skip_ws(b, &mut i);
            if i >= b.len() || b[i] != b':' { return Err(PatchError::InvalidJson); }
            i += 1;
            skip_ws(b, &mut i);
            let v = parse_str(b, &mut i)?;
            match k.as_str() {
                "op" => op = Some(v),
                "key" => key = Some(v),
                "value" => val = Some(v),
                _ => {}
            }
            skip_ws(b, &mut i);
            if i < b.len() && b[i] == b',' { i += 1; continue; }
            if i < b.len() && b[i] == b'}' { i += 1; break; }
            return Err(PatchError::InvalidJson);
        }
        ops.push((op.ok_or(PatchError::InvalidJson)?, key.ok_or(PatchError::InvalidJson)?, val.unwrap_or_default()));
        skip_ws(b, &mut i);
        if i < b.len() && b[i] == b',' { i += 1; continue; }
        if i < b.len() && b[i] == b']' { i += 1; break; }
        return Err(PatchError::InvalidJson);
    }
    skip_ws(b, &mut i);
    if i != b.len() { return Err(PatchError::InvalidJson); }

    let mut staged = doc.clone();
    for (op, k, v) in ops {
        match op.as_str() {
            "add" => {
                if staged.contains_key(&k) { return Err(PatchError::KeyExists); }
                staged.insert(k, v);
            }
            "replace" => {
                if !staged.contains_key(&k) { return Err(PatchError::KeyMissing); }
                staged.insert(k, v);
            }
            "remove" => {
                if staged.remove(&k).is_none() { return Err(PatchError::KeyMissing); }
            }
            _ => return Err(PatchError::InvalidOp),
        }
    }
    *doc = staged;
    Ok(())
}
