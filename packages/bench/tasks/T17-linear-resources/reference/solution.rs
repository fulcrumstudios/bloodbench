#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Underflow {
    pub step: usize,
}

pub struct Tx {
    original: u64,
    pending: u64,
}

pub fn begin_tx(initial: u64) -> Tx {
    Tx { original: initial, pending: initial }
}

pub fn commit_tx(tx: Tx) -> u64 {
    tx.pending
}

pub fn rollback_tx(tx: Tx) -> u64 {
    tx.original
}

pub fn apply_deltas(initial: u64, deltas: Vec<i64>) -> Result<u64, Underflow> {
    let mut tx = begin_tx(initial);
    for (i, d) in deltas.into_iter().enumerate() {
        if d < 0 {
            let mag = d.unsigned_abs();
            if mag > tx.pending {
                let _ = rollback_tx(tx);
                return Err(Underflow { step: i });
            }
            tx.pending -= mag;
        } else {
            tx.pending += d as u64;
        }
    }
    Ok(commit_tx(tx))
}
