use std::cmp::Ordering;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadSemver;

struct Parsed {
    raw: String,
    major: u64,
    minor: u64,
    patch: u64,
    pre: Option<String>,
}

fn parse_num(s: &str) -> Result<u64, BadSemver> {
    if s.is_empty() || (s.len() > 1 && s.starts_with('0')) || !s.bytes().all(|b| b.is_ascii_digit()) {
        return Err(BadSemver);
    }
    s.parse::<u64>().map_err(|_| BadSemver)
}

fn parse_one(s: String) -> Result<Parsed, BadSemver> {
    let (core, pre) = match s.split_once('-') {
        Some((c, p)) => {
            if p.is_empty() {
                return Err(BadSemver);
            }
            (c, Some(p.to_string()))
        }
        None => (s.as_str(), None),
    };
    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() != 3 {
        return Err(BadSemver);
    }
    Ok(Parsed {
        major: parse_num(parts[0])?,
        minor: parse_num(parts[1])?,
        patch: parse_num(parts[2])?,
        pre,
        raw: s,
    })
}

pub fn sort_versions(versions: Vec<String>) -> Result<Vec<String>, BadSemver> {
    let mut items = Vec::with_capacity(versions.len());
    for v in versions {
        items.push(parse_one(v)?);
    }
    items.sort_by(|a, b| {
        (a.major, a.minor, a.patch).cmp(&(b.major, b.minor, b.patch)).then_with(|| {
            match (&a.pre, &b.pre) {
                (None, None) => Ordering::Equal,
                (None, Some(_)) => Ordering::Greater,
                (Some(_), None) => Ordering::Less,
                (Some(pa), Some(pb)) => pa.cmp(pb),
            }
        })
    });
    Ok(items.into_iter().map(|p| p.raw).collect())
}
