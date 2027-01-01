use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TplError {
    UnclosedTag { at: usize },
    UnexpectedClose { at: usize },
    EmptyKey { at: usize },
    MissingKey { key: String },
}

pub fn render_template(tpl: &str, vars: &HashMap<String, String>) -> Result<String, TplError> {
    let b = tpl.as_bytes();
    let mut out = String::with_capacity(tpl.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'\\' && i + 2 < b.len() && ((b[i + 1] == b'{' && b[i + 2] == b'{') || (b[i + 1] == b'}' && b[i + 2] == b'}')) {
            out.push(b[i + 1] as char);
            out.push(b[i + 2] as char);
            i += 3;
            continue;
        }
        if i + 1 < b.len() && b[i] == b'}' && b[i + 1] == b'}' {
            return Err(TplError::UnexpectedClose { at: i });
        }
        if i + 1 < b.len() && b[i] == b'{' && b[i + 1] == b'{' {
            let start = i;
            i += 2;
            let body_start = i;
            let mut close_pos = None;
            while i + 1 < b.len() {
                if b[i] == b'{' && b[i + 1] == b'{' {
                    return Err(TplError::UnclosedTag { at: start });
                }
                if b[i] == b'}' && b[i + 1] == b'}' {
                    close_pos = Some(i);
                    break;
                }
                i += 1;
            }
            let Some(cp) = close_pos else {
                return Err(TplError::UnclosedTag { at: start });
            };
            let key = tpl[body_start..cp].trim();
            if key.is_empty() {
                return Err(TplError::EmptyKey { at: start });
            }
            let Some(val) = vars.get(key) else {
                return Err(TplError::MissingKey { key: key.to_string() });
            };
            out.push_str(val);
            i = cp + 2;
            continue;
        }
        let ch = tpl[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    Ok(out)
}
