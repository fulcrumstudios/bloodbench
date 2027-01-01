use task_rle::{decode, encode};

#[test]
fn rle_basic_examples() {
    assert_eq!(encode(""), "");
    assert_eq!(encode("a"), "1a");
    assert_eq!(encode("aaabbc"), "3a2b1c");
    assert_eq!(encode("ZZZaaa"), "3Z3a");
    assert_eq!(decode("").unwrap(), "");
    assert_eq!(decode("1a").unwrap(), "a");
    assert_eq!(decode("12a1b").unwrap(), "aaaaaaaaaaaab");
    assert_eq!(decode("3Z3a").unwrap(), "ZZZaaa");
}

#[test]
fn rle_rejects_malformed() {
    assert!(decode("a").is_err());
    assert!(decode("0a").is_err());
    assert!(decode("3").is_err());
    assert!(decode("2!").is_err());
    assert!(decode("100001a").is_err());
}

#[test]
fn rle_roundtrip_deterministic_sweep() {
    let alphabet = [b'a', b'b', b'A', b'Z'];
    let mut state: u64 = 0x9e3779b97f4a7c15;
    for _ in 0..64 {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        let len = (state >> 32) as usize % 40;
        let mut s = String::with_capacity(len);
        for _ in 0..len {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
            s.push(alphabet[((state >> 48) as usize) % alphabet.len()] as char);
        }
        let enc = encode(&s);
        let dec = decode(&enc).expect("roundtrip decode failed");
        assert_eq!(dec, s);
    }
}
