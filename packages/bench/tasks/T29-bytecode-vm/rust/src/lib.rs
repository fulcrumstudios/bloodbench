#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VmError {
    TruncatedInstr, OutOfGas, StackUnderflow, StackOverflow, CallDepthOverflow,
    InvalidOpcode, InvalidJump, InvalidSlot, DivByZero, ArithOverflow,
}
pub fn exec_vm(_code: &[u8], _max_steps: u64) -> Result<i64, VmError> { Err(VmError::InvalidOpcode) }
