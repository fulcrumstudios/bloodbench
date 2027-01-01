pub fn sum_kv_field(blob: &str, target_key: &str) -> u64 {
    if target_key.is_empty() {
        return 0;
    }
    let mut total = 0u64;
    for tok in blob.split_ascii_whitespace() {
        if let Some((k, v)) = tok.split_once('=') {
            if k == target_key && !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()) {
                if let Ok(n) = v.parse::<u64>() {
                    total += n;
                }
            }
        }
    }
    total
}
