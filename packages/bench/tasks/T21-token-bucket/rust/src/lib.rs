pub struct Bucket {
    _cap: u64,
}

pub fn new_bucket(cap: u64, _rate_per_sec: u64, _start_ms: u64) -> Bucket {
    Bucket { _cap: cap }
}

pub fn take(_b: &mut Bucket, _now_ms: u64, _cost: u64) -> bool {
    false
}

pub fn available(_b: &mut Bucket, _now_ms: u64) -> u64 {
    0
}
