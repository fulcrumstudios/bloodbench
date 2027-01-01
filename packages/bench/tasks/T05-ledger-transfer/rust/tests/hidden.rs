use task_ledger::{balance, deposit, new_ledger, transfer, TransferError};

#[test]
fn ledger_precedence_and_atomic() {
    let mut l = new_ledger();
    assert_eq!(balance(&l, "alice"), 0);
    assert_eq!(transfer(&mut l, "alice", "alice", 0), Err(TransferError::ZeroAmount));
    assert_eq!(transfer(&mut l, "alice", "alice", 10), Err(TransferError::SameAccount));
    assert_eq!(transfer(&mut l, "alice", "bob", 10), Err(TransferError::UnknownAccount));

    deposit(&mut l, "alice", 50);
    assert_eq!(balance(&l, "alice"), 50);
    assert_eq!(transfer(&mut l, "alice", "bob", 51), Err(TransferError::InsufficientFunds));
    assert_eq!(balance(&l, "alice"), 50);
    assert_eq!(balance(&l, "bob"), 0);

    transfer(&mut l, "alice", "bob", 20).unwrap();
    assert_eq!(balance(&l, "alice"), 30);
    assert_eq!(balance(&l, "bob"), 20);
    deposit(&mut l, "bob", 5);
    assert_eq!(balance(&l, "bob"), 25);
}

#[test]
fn ledger_conserves_supply() {
    let names = ["a", "b", "c", "d"];
    let mut state: u64 = 0xfeedfacecafebeef;
    for _ in 0..32 {
        let mut l = new_ledger();
        let mut total = 0u64;
        for _ in 0..50 {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
            let op = (state >> 32) % 3;
            if op == 0 {
                state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
                let acc = names[((state >> 32) as usize) % 4];
                state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
                let amt = (state >> 32) % 100;
                deposit(&mut l, acc, amt);
                total += amt;
            } else {
                state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
                let from = names[((state >> 32) as usize) % 4];
                state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
                let to = names[((state >> 32) as usize) % 4];
                state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
                let amt = (state >> 32) % 80;
                let _ = transfer(&mut l, from, to, amt);
            }
            let sum: u64 = names.iter().map(|n| balance(&l, n)).sum();
            assert_eq!(sum, total);
        }
    }
}
