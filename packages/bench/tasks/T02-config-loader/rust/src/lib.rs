pub trait TextFs {
    fn read_text(&self, path: &str) -> Result<String, String>;
}

pub fn load_port<F: TextFs>(_fs: &F, _path: &str, _fallback: u64) -> u64 {
    0
}
