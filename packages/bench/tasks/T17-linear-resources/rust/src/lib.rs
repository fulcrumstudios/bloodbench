#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Underflow {
    pub step: usize,
}

pub struct Tx {
    _original: u64,
    _pending: u64,
}

pub fn begin_tx(initial: u64) -> Tx {
    Tx { _original: initial, _pending: initial }
}

pub fn commit_tx(_tx: Tx) -> u64 {
    0
}

pub fn rollback_tx(_tx: Tx) -> u64 {
    0
}

pub fn apply_deltas(_initial: u64, _deltas: Vec<i64>) -> Result<u64, Underflow> {
    Err(Underflow { step: 0 })
}
