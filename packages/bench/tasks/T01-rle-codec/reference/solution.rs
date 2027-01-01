#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Malformed {
    pub at: usize,
}

pub fn encode(input: &str) -> String {
    let bytes = input.as_bytes();
    if bytes.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(bytes.len() * 2);
    let mut i = 0;
    while i < bytes.len() {
        let cur = bytes[i];
        let mut run = 1;
        while i + run < bytes.len() && bytes[i + run] == cur {
            run += 1;
        }
        out.push_str(&run.to_string());
        out.push(cur as char);
        i += run;
    }
    out
}

pub fn decode(input: &str) -> Result<String, Malformed> {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let start = i;
        let mut count: usize = 0;
        let mut digits = 0;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            if count > 100_000 {
                return Err(Malformed { at: start });
            }
            count = count * 10 + (bytes[i] - b'0') as usize;
            digits += 1;
            i += 1;
        }
        if digits == 0 || count == 0 || count > 100_000 || i >= bytes.len() {
            return Err(Malformed { at: start });
        }
        let sym = bytes[i];
        if !sym.is_ascii_alphabetic() {
            return Err(Malformed { at: i });
        }
        for _ in 0..count {
            out.push(sym as char);
        }
        i += 1;
    }
    Ok(out)
}
