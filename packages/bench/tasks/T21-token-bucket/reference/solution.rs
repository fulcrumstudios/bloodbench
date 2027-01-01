pub struct Bucket {
    cap: u64,
    rate_per_sec: u64,
    tokens: u64,
    last_ms: u64,
    rem_milli: u64,
}

pub fn new_bucket(cap: u64, rate_per_sec: u64, start_ms: u64) -> Bucket {
    Bucket { cap, rate_per_sec, tokens: cap, last_ms: start_ms, rem_milli: 0 }
}

fn refill(b: &mut Bucket, now_ms: u64) {
    if now_ms <= b.last_ms {
        return;
    }
    let dt = now_ms - b.last_ms;
    b.last_ms = now_ms;
    if b.tokens >= b.cap {
        b.rem_milli = 0;
        return;
    }
    let total_milli = b.rem_milli + dt * b.rate_per_sec;
    let added = total_milli / 1000;
    b.rem_milli = total_milli % 1000;
    if b.tokens + added >= b.cap {
        b.tokens = b.cap;
        b.rem_milli = 0;
    } else {
        b.tokens += added;
    }
}

pub fn take(b: &mut Bucket, now_ms: u64, cost: u64) -> bool {
    refill(b, now_ms);
    if cost <= b.tokens {
        b.tokens -= cost;
        true
    } else {
        false
    }
}

pub fn available(b: &mut Bucket, now_ms: u64) -> u64 {
    refill(b, now_ms);
    b.tokens
}
