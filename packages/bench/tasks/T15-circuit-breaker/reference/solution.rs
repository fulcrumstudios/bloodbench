#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BreakerState {
    Closed,
    Open,
    HalfOpen,
}

pub struct Breaker {
    fail_threshold: u64,
    cooldown_ms: u64,
    consecutive_failures: u64,
    tripped: bool,
    opened_at: u64,
    half_open: bool,
    probe_in_flight: bool,
}

pub fn new_breaker(fail_threshold: u64, cooldown_ms: u64) -> Breaker {
    Breaker {
        fail_threshold,
        cooldown_ms,
        consecutive_failures: 0,
        tripped: false,
        opened_at: 0,
        half_open: false,
        probe_in_flight: false,
    }
}

pub fn state(b: &Breaker, now_ms: u64) -> BreakerState {
    if b.half_open {
        return BreakerState::HalfOpen;
    }
    if !b.tripped {
        return BreakerState::Closed;
    }
    if now_ms >= b.opened_at && now_ms - b.opened_at >= b.cooldown_ms {
        BreakerState::HalfOpen
    } else {
        BreakerState::Open
    }
}

pub fn allow_call(b: &mut Breaker, now_ms: u64) -> bool {
    if b.half_open {
        if b.probe_in_flight {
            return false;
        }
        b.probe_in_flight = true;
        return true;
    }
    if !b.tripped {
        return true;
    }
    if now_ms >= b.opened_at && now_ms - b.opened_at >= b.cooldown_ms {
        b.half_open = true;
        b.probe_in_flight = true;
        return true;
    }
    false
}

pub fn record_success(b: &mut Breaker) {
    b.consecutive_failures = 0;
    b.tripped = false;
    b.half_open = false;
    b.probe_in_flight = false;
}

pub fn record_failure(b: &mut Breaker, now_ms: u64) {
    if b.half_open {
        b.half_open = false;
        b.probe_in_flight = false;
        b.tripped = true;
        b.opened_at = now_ms;
        return;
    }
    b.consecutive_failures += 1;
    if b.consecutive_failures >= b.fail_threshold {
        b.tripped = true;
        b.opened_at = now_ms;
    }
}
