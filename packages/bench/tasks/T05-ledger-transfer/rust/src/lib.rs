use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransferError {
    ZeroAmount,
    SameAccount,
    UnknownAccount,
    InsufficientFunds,
}

pub struct Ledger {
    _accounts: HashMap<String, u64>,
}

pub fn new_ledger() -> Ledger {
    Ledger { _accounts: HashMap::new() }
}

pub fn deposit(_ledger: &mut Ledger, _account: &str, _amount: u64) {}

pub fn balance(_ledger: &Ledger, _account: &str) -> u64 {
    0
}

pub fn transfer(_ledger: &mut Ledger, _from: &str, _to: &str, _amount: u64) -> Result<(), TransferError> {
    Err(TransferError::ZeroAmount)
}
