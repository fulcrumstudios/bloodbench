#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CsvError {
    pub at: usize,
}

pub fn parse_csv_line(line: &str) -> Result<Vec<String>, CsvError> {
    let bytes = line.as_bytes();
    if bytes.is_empty() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    let mut i = 0;
    loop {
        if i < bytes.len() && bytes[i] == b'"' {
            let start = i;
            i += 1;
            let mut buf = Vec::new();
            let mut closed = false;
            while i < bytes.len() {
                if bytes[i] == b'"' {
                    if i + 1 < bytes.len() && bytes[i + 1] == b'"' {
                        buf.push(b'"');
                        i += 2;
                    } else {
                        i += 1;
                        closed = true;
                        break;
                    }
                } else {
                    buf.push(bytes[i]);
                    i += 1;
                }
            }
            if !closed {
                return Err(CsvError { at: start });
            }
            out.push(String::from_utf8(buf).map_err(|_| CsvError { at: start })?);
            if i == bytes.len() {
                break;
            }
            if bytes[i] != b',' {
                return Err(CsvError { at: i });
            }
            i += 1;
        } else {
            let start = i;
            let mut buf = Vec::new();
            while i < bytes.len() && bytes[i] != b',' {
                if bytes[i] == b'"' {
                    return Err(CsvError { at: i });
                }
                buf.push(bytes[i]);
                i += 1;
            }
            out.push(String::from_utf8(buf).map_err(|_| CsvError { at: start })?);
            if i == bytes.len() {
                break;
            }
            i += 1;
        }
    }
    Ok(out)
}
