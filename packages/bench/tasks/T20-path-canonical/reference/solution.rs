pub fn canonicalize_posix(path: &str) -> String {
    let abs = path.starts_with('/');
    let mut stack: Vec<&str> = Vec::new();
    for p in path.split('/') {
        if p.is_empty() || p == "." {
            continue;
        }
        if p == ".." {
            if stack.last().is_some_and(|&top| top != "..") {
                stack.pop();
            } else if !abs {
                stack.push("..");
            }
        } else {
            stack.push(p);
        }
    }
    if stack.is_empty() {
        return if abs { "/".to_string() } else { ".".to_string() };
    }
    let joined = stack.join("/");
    if abs { format!("/{joined}") } else { joined }
}
