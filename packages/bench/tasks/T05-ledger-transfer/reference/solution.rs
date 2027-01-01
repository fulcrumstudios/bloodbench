use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransferError {
    ZeroAmount,
    SameAccount,
    UnknownAccount,
    InsufficientFunds,
}

pub struct Ledger {
    accounts: HashMap<String, u64>,
}

pub fn new_ledger() -> Ledger {
    Ledger { accounts: HashMap::new() }
}

pub fn deposit(ledger: &mut Ledger, account: &str, amount: u64) {
    let entry = ledger.accounts.entry(account.to_string()).or_insert(0);
    *entry += amount;
}

pub fn balance(ledger: &Ledger, account: &str) -> u64 {
    ledger.accounts.get(account).copied().unwrap_or(0)
}

pub fn transfer(ledger: &mut Ledger, from: &str, to: &str, amount: u64) -> Result<(), TransferError> {
    if amount == 0 {
        return Err(TransferError::ZeroAmount);
    }
    if from == to {
        return Err(TransferError::SameAccount);
    }
    let Some(&from_bal) = ledger.accounts.get(from) else {
        return Err(TransferError::UnknownAccount);
    };
    if from_bal < amount {
        return Err(TransferError::InsufficientFunds);
    }
    ledger.accounts.insert(from.to_string(), from_bal - amount);
    let to_bal = ledger.accounts.get(to).copied().unwrap_or(0);
    ledger.accounts.insert(to.to_string(), to_bal + amount);
    Ok(())
}
