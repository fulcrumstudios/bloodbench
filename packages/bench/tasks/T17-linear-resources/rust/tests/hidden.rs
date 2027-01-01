use task_linear::{apply_deltas, begin_tx, commit_tx, rollback_tx, Underflow};

#[test]
fn tx_and_deltas() {
    assert_eq!(commit_tx(begin_tx(100)), 100);
    assert_eq!(rollback_tx(begin_tx(75)), 75);
    assert_eq!(apply_deltas(50, vec![10, -25, 40, -25]), Ok(50));
    assert_eq!(apply_deltas(12, vec![]), Ok(12));
    assert_eq!(apply_deltas(50, vec![10, -70, 100]), Err(Underflow { step: 1 }));
    assert_eq!(apply_deltas(50, vec![-50, 5]), Ok(5));
}
