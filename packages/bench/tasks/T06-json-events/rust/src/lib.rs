#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadEvent;

pub fn boost_event_score(_raw_json: &str, _bonus: u64) -> Result<u64, BadEvent> {
    Err(BadEvent)
}

pub fn encode_event(_id: u64, _kind: &str, _score: u64) -> String {
    "{}".to_string()
}
