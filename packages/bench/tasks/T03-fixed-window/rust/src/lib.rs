pub struct FixedWindow {
    _limit: u64,
    _window_ms: u64,
}

pub fn new_limiter(limit: u64, window_ms: u64) -> FixedWindow {
    FixedWindow { _limit: limit, _window_ms: window_ms }
}

pub fn allow(_lim: &mut FixedWindow, _now_ms: u64) -> bool {
    false
}

pub fn remaining(_lim: &FixedWindow, _now_ms: u64) -> u64 {
    0
}
