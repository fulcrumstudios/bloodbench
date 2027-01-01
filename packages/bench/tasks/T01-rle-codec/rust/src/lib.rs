#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Malformed {
    pub at: usize,
}

pub fn encode(_input: &str) -> String {
    String::new()
}

pub fn decode(_input: &str) -> Result<String, Malformed> {
    Err(Malformed { at: 0 })
}
