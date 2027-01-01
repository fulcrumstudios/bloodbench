use task_limiter::{allow, new_limiter, remaining};

#[test]
fn limiter_edge_cases() {
    let mut z = new_limiter(0, 100);
    assert!(!allow(&mut z, 10));
    assert_eq!(remaining(&z, 10), 0);

    let mut z2 = new_limiter(5, 0);
    assert!(!allow(&mut z2, 10));
    assert_eq!(remaining(&z2, 10), 0);

    let mut lim = new_limiter(2, 100);
    assert_eq!(remaining(&lim, 50), 2);
    assert!(allow(&mut lim, 50));
    assert_eq!(remaining(&lim, 50), 1);
    assert!(allow(&mut lim, 149));
    assert_eq!(remaining(&lim, 149), 0);
    assert!(!allow(&mut lim, 149));
    assert!(!allow(&mut lim, 40));
    assert_eq!(remaining(&lim, 40), 0);
    assert_eq!(remaining(&lim, 150), 2);
    assert!(allow(&mut lim, 150));
    assert_eq!(remaining(&lim, 150), 1);
}

#[test]
fn limiter_property_sweep() {
    let mut state: u64 = 0x123456789abcdef0;
    for _ in 0..32 {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        let limit = ((state >> 32) % 6) + 1;
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        let win = ((state >> 32) % 50) + 10;
        let mut lim = new_limiter(limit, win);
        let mut now = 100u64;
        let mut cur_start = 0u64;
        let mut cur_acc = 0u64;
        let mut has_win = false;

        for _ in 0..40 {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
            now += (state >> 32) % 35;
            let rem_before = remaining(&lim, now);
            let ok = allow(&mut lim, now);
            assert_eq!(ok, rem_before > 0);
            if !has_win || now - cur_start >= win {
                cur_start = now;
                cur_acc = if ok { 1 } else { 0 };
                has_win = true;
            } else if ok {
                cur_acc += 1;
            }
            assert!(cur_acc <= limit);
        }
    }
}
