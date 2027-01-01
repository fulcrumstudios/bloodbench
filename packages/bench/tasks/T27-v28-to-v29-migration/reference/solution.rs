#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameError { TooShort, BadMagic, LengthMismatch, BadChecksum, PayloadTooLarge }

pub fn mix_checksum(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h = (h ^ (b as u64)).wrapping_mul(0x100000001b3);
    }
    h ^ (h >> 33)
}

pub fn validate_frame(frame: &[u8]) -> Result<u64, FrameError> {
    if frame.len() < 12 { return Err(FrameError::TooShort); }
    if frame[0] != 0x42 || frame[1] != 0x4c { return Err(FrameError::BadMagic); }
    let plen = u16::from_be_bytes([frame[2], frame[3]]) as usize;
    if frame.len() != 4 + plen + 8 { return Err(FrameError::LengthMismatch); }
    let expected = mix_checksum(&frame[4..4 + plen]);
    let actual = u64::from_be_bytes(frame[4 + plen..4 + plen + 8].try_into().unwrap());
    if actual != expected { return Err(FrameError::BadChecksum); }
    Ok(expected)
}

pub fn encode_frame(payload: &[u8]) -> Result<Vec<u8>, FrameError> {
    if payload.len() > 65535 { return Err(FrameError::PayloadTooLarge); }
    let sum = mix_checksum(payload);
    let mut out = Vec::with_capacity(12 + payload.len());
    out.push(0x42);
    out.push(0x4c);
    out.extend_from_slice(&(payload.len() as u16).to_be_bytes());
    out.extend_from_slice(payload);
    out.extend_from_slice(&sum.to_be_bytes());
    Ok(out)
}
