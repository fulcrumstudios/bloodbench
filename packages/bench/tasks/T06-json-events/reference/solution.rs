#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadEvent;

pub fn boost_event_score(raw_json: &str, bonus: u64) -> Result<u64, BadEvent> {
    let s = raw_json.trim();
    if !s.starts_with('{') || !s.ends_with('}') {
        return Err(BadEvent);
    }
    let inner = &s[1..s.len() - 1];
    let mut id: Option<u64> = None;
    let mut kind: Option<String> = None;
    let mut score: Option<u64> = None;

    for part in inner.split(',') {
        let mut kv = part.splitn(2, ':');
        let k = kv.next().ok_or(BadEvent)?.trim();
        let v = kv.next().ok_or(BadEvent)?.trim();
        if !k.starts_with('"') || !k.ends_with('"') || k.len() < 2 {
            return Err(BadEvent);
        }
        let key = &k[1..k.len() - 1];
        match key {
            "id" => id = Some(v.parse::<u64>().map_err(|_| BadEvent)?),
            "score" => score = Some(v.parse::<u64>().map_err(|_| BadEvent)?),
            "kind" => {
                if !v.starts_with('"') || !v.ends_with('"') || v.len() < 2 {
                    return Err(BadEvent);
                }
                let val = &v[1..v.len() - 1];
                if val.is_empty() {
                    return Err(BadEvent);
                }
                kind = Some(val.to_string());
            }
            _ => {}
        }
    }

    if id.is_some() && kind.is_some() {
        score.map(|sc| sc + bonus).ok_or(BadEvent)
    } else {
        Err(BadEvent)
    }
}

pub fn encode_event(id: u64, kind: &str, score: u64) -> String {
    let escaped = kind.replace('\\', "\\\\").replace('"', "\\\"");
    format!(r#"{{"id":{id},"kind":"{escaped}","score":{score}}}"#)
}
