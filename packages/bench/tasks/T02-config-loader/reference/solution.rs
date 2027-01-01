pub trait TextFs {
    fn read_text(&self, path: &str) -> Result<String, String>;
}

pub fn load_port<F: TextFs>(fs: &F, path: &str, fallback: u64) -> u64 {
    let Ok(text) = fs.read_text(path) else {
        return fallback;
    };
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Ok(port) = line.parse::<u64>() {
            if (1..=65535).contains(&port) {
                return port;
            }
        }
        return fallback;
    }
    fallback
}
