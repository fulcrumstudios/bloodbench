#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameError { TooShort, BadMagic, LengthMismatch, BadChecksum, PayloadTooLarge }
pub fn mix_checksum(_bytes: &[u8]) -> u64 { 0 }
pub fn validate_frame(_frame: &[u8]) -> Result<u64, FrameError> { Err(FrameError::TooShort) }
pub fn encode_frame(_payload: &[u8]) -> Result<Vec<u8>, FrameError> { Err(FrameError::PayloadTooLarge) }
