#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VmError {
    TruncatedInstr, OutOfGas, StackUnderflow, StackOverflow, CallDepthOverflow,
    InvalidOpcode, InvalidJump, InvalidSlot, DivByZero, ArithOverflow,
}

pub fn exec_vm(code: &[u8], max_steps: u64) -> Result<i64, VmError> {
    let mut stack = [0i64; 32];
    let mut locals = [0i64; 8];
    let mut calls = [0usize; 8];
    let mut sp = 0usize;
    let mut csp = 0usize;
    let mut ip = 0usize;
    let mut steps = 0u64;

    loop {
        if ip >= code.len() { return Err(VmError::TruncatedInstr); }
        if steps >= max_steps { return Err(VmError::OutOfGas); }
        steps += 1;
        let op = code[ip];
        ip += 1;
        match op {
            0x01 => {
                if ip >= code.len() { return Err(VmError::TruncatedInstr); }
                let val = (code[ip] as i8) as i64;
                ip += 1;
                if sp >= 32 { return Err(VmError::StackOverflow); }
                stack[sp] = val;
                sp += 1;
            }
            0x02 | 0x03 | 0x04 => {
                if sp < 2 { return Err(VmError::StackUnderflow); }
                let b = stack[sp - 1];
                let a = stack[sp - 2];
                sp -= 1;
                stack[sp - 1] = match op {
                    0x02 => a.checked_add(b),
                    0x03 => a.checked_sub(b),
                    _ => a.checked_mul(b),
                }.ok_or(VmError::ArithOverflow)?;
            }
            0x05 => {
                if sp < 2 { return Err(VmError::StackUnderflow); }
                let b = stack[sp - 1];
                let a = stack[sp - 2];
                if b == 0 { return Err(VmError::DivByZero); }
                let res = a.checked_div(b).ok_or(VmError::ArithOverflow)?;
                sp -= 1;
                stack[sp - 1] = res;
            }
            0x06 => {
                if sp == 0 { return Err(VmError::StackUnderflow); }
                if sp >= 32 { return Err(VmError::StackOverflow); }
                stack[sp] = stack[sp - 1];
                sp += 1;
            }
            0x07 => {
                if sp < 2 { return Err(VmError::StackUnderflow); }
                stack.swap(sp - 1, sp - 2);
            }
            0x08 => {
                if ip >= code.len() { return Err(VmError::TruncatedInstr); }
                let slot = code[ip] as usize;
                ip += 1;
                if slot >= 8 { return Err(VmError::InvalidSlot); }
                if sp >= 32 { return Err(VmError::StackOverflow); }
                stack[sp] = locals[slot];
                sp += 1;
            }
            0x09 => {
                if ip >= code.len() { return Err(VmError::TruncatedInstr); }
                let slot = code[ip] as usize;
                ip += 1;
                if slot >= 8 { return Err(VmError::InvalidSlot); }
                if sp == 0 { return Err(VmError::StackUnderflow); }
                sp -= 1;
                locals[slot] = stack[sp];
            }
            0x0a => {
                if ip >= code.len() { return Err(VmError::TruncatedInstr); }
                let target = code[ip] as usize;
                ip += 1;
                if sp == 0 { return Err(VmError::StackUnderflow); }
                sp -= 1;
                if stack[sp] == 0 {
                    if target >= code.len() { return Err(VmError::InvalidJump); }
                    ip = target;
                }
            }
            0x0b => {
                if ip >= code.len() { return Err(VmError::TruncatedInstr); }
                let target = code[ip] as usize;
                ip += 1;
                if target >= code.len() { return Err(VmError::InvalidJump); }
                if csp >= 8 { return Err(VmError::CallDepthOverflow); }
                calls[csp] = ip;
                csp += 1;
                ip = target;
            }
            0x0c => {
                if csp == 0 { return Err(VmError::StackUnderflow); }
                csp -= 1;
                ip = calls[csp];
            }
            0xff => {
                if sp == 0 { return Err(VmError::StackUnderflow); }
                return Ok(stack[sp - 1]);
            }
            _ => return Err(VmError::InvalidOpcode),
        }
    }
}
