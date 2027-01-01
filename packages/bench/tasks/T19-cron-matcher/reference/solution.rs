#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadCron;

fn parse_uint(s: &str) -> Result<u64, BadCron> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return Err(BadCron);
    }
    s.parse::<u64>().map_err(|_| BadCron)
}

fn match_item(item: &str, val: u64, lo: u64, hi: u64) -> Result<bool, BadCron> {
    if item.is_empty() {
        return Err(BadCron);
    }
    let (range_part, step, has_slash) = match item.split_once('/') {
        Some((r, s)) => {
            let st = parse_uint(s)?;
            if st == 0 {
                return Err(BadCron);
            }
            (r, st, true)
        }
        None => (item, 1, false),
    };
    if range_part == "*" {
        return Ok(val >= lo && val <= hi && (val - lo) % step == 0);
    }
    if let Some((a_s, b_s)) = range_part.split_once('-') {
        let a = parse_uint(a_s)?;
        let b = parse_uint(b_s)?;
        if a < lo || b > hi || a > b {
            return Err(BadCron);
        }
        return Ok(val >= a && val <= b && (val - a) % step == 0);
    }
    if has_slash {
        return Err(BadCron);
    }
    let n = parse_uint(range_part)?;
    if n < lo || n > hi {
        return Err(BadCron);
    }
    Ok(val == n)
}

fn match_field(field: &str, val: u64, lo: u64, hi: u64) -> Result<bool, BadCron> {
    if field.is_empty() {
        return Err(BadCron);
    }
    let mut matched = false;
    for item in field.split(',') {
        if match_item(item, val, lo, hi)? {
            matched = true;
        }
    }
    Ok(matched)
}

pub fn cron_matches(expr: &str, minute: u64, hour: u64, dom: u64, month: u64, dow: u64) -> Result<bool, BadCron> {
    let fields: Vec<&str> = expr.split_whitespace().collect();
    if fields.len() != 5 {
        return Err(BadCron);
    }
    let m1 = match_field(fields[0], minute, 0, 59)?;
    let m2 = match_field(fields[1], hour, 0, 23)?;
    let m3 = match_field(fields[2], dom, 1, 31)?;
    let m4 = match_field(fields[3], month, 1, 12)?;
    let m5 = match_field(fields[4], dow, 0, 6)?;
    Ok(m1 && m2 && m3 && m4 && m5)
}
