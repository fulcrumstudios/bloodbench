use task_breaker::{allow_call, new_breaker, record_failure, record_success, state, BreakerState};

#[test]
fn breaker_state_machine() {
    let mut b = new_breaker(2, 100);
    assert_eq!(state(&b, 0), BreakerState::Closed);
    assert!(allow_call(&mut b, 10));
    record_failure(&mut b, 10);
    assert_eq!(state(&b, 15), BreakerState::Closed);
    record_success(&mut b);
    record_failure(&mut b, 20);
    assert_eq!(state(&b, 20), BreakerState::Closed);
    record_failure(&mut b, 25);
    assert_eq!(state(&b, 25), BreakerState::Open);
    assert!(!allow_call(&mut b, 124));
    assert_eq!(state(&b, 124), BreakerState::Open);

    assert_eq!(state(&b, 125), BreakerState::HalfOpen);
    assert!(allow_call(&mut b, 125));
    assert!(!allow_call(&mut b, 126));

    record_failure(&mut b, 130);
    assert_eq!(state(&b, 229), BreakerState::Open);
    assert!(!allow_call(&mut b, 229));

    assert_eq!(state(&b, 230), BreakerState::HalfOpen);
    assert!(allow_call(&mut b, 230));
    record_success(&mut b);
    assert_eq!(state(&b, 231), BreakerState::Closed);
    assert!(allow_call(&mut b, 231));
}
