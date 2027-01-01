pub struct FixedWindow {
    limit: u64,
    window_ms: u64,
    window_start: u64,
    used: u64,
    initialized: bool,
}

pub fn new_limiter(limit: u64, window_ms: u64) -> FixedWindow {
    FixedWindow {
        limit,
        window_ms,
        window_start: 0,
        used: 0,
        initialized: false,
    }
}

pub fn allow(lim: &mut FixedWindow, now_ms: u64) -> bool {
    if lim.limit == 0 || lim.window_ms == 0 {
        return false;
    }
    if !lim.initialized {
        lim.initialized = true;
        lim.window_start = now_ms;
        lim.used = 1;
        return true;
    }
    if now_ms < lim.window_start {
        return false;
    }
    if now_ms - lim.window_start >= lim.window_ms {
        lim.window_start = now_ms;
        lim.used = 1;
        return true;
    }
    if lim.used < lim.limit {
        lim.used += 1;
        return true;
    }
    false
}

pub fn remaining(lim: &FixedWindow, now_ms: u64) -> u64 {
    if lim.limit == 0 || lim.window_ms == 0 {
        return 0;
    }
    if !lim.initialized {
        return lim.limit;
    }
    if now_ms < lim.window_start {
        return 0;
    }
    if now_ms - lim.window_start >= lim.window_ms {
        return lim.limit;
    }
    lim.limit.saturating_sub(lim.used)
}
