use task_migrate::*;

#[test]
fn round_trip_and_errors() {
    let f = encode_frame(b"hello").unwrap();
    assert_eq!(validate_frame(&f).unwrap(), mix_checksum(b"hello"));
    assert_eq!(validate_frame(&[0x42, 0x4c]), Err(FrameError::TooShort));
    let mut bad_m = f.clone(); bad_m[0] = 0;
    assert_eq!(validate_frame(&bad_m), Err(FrameError::BadMagic));
    let mut bad_l = f.clone(); bad_l.push(0);
    assert_eq!(validate_frame(&bad_l), Err(FrameError::LengthMismatch));
    let mut bad_c = f.clone(); bad_c[5] ^= 1;
    assert_eq!(validate_frame(&bad_c), Err(FrameError::BadChecksum));
}
