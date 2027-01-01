#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BreakerState {
    Closed,
    Open,
    HalfOpen,
}

pub struct Breaker {
    _fail_threshold: u64,
    _cooldown_ms: u64,
}

pub fn new_breaker(fail_threshold: u64, cooldown_ms: u64) -> Breaker {
    Breaker { _fail_threshold: fail_threshold, _cooldown_ms: cooldown_ms }
}

pub fn state(_b: &Breaker, _now_ms: u64) -> BreakerState {
    BreakerState::Closed
}

pub fn allow_call(_b: &mut Breaker, _now_ms: u64) -> bool {
    false
}

pub fn record_success(_b: &mut Breaker) {}
pub fn record_failure(_b: &mut Breaker, _now_ms: u64) {}
