use task_retry::{fetch_with_backoff, ApiError, FetchFailed, RemoteApi};

struct MockApi {
    fail_until: u64,
    fatal_at: Option<u64>,
    sleeps: Vec<u64>,
    calls: u64,
}

impl RemoteApi for MockApi {
    fn call(&mut self, attempt: u64) -> Result<String, ApiError> {
        self.calls += 1;
        if self.fatal_at == Some(attempt) {
            return Err(ApiError::Fatal);
        }
        if attempt < self.fail_until {
            return Err(ApiError::Transient);
        }
        Ok(format!("ok-on-{attempt}"))
    }
    fn sleep_ms(&mut self, ms: u64) {
        self.sleeps.push(ms);
    }
}

#[test]
fn retry_backoff_behavior() {
    let mut a = MockApi { fail_until: 2, fatal_at: None, sleeps: vec![], calls: 0 };
    assert_eq!(fetch_with_backoff(&mut a, 4, 100), Ok("ok-on-2".to_string()));
    assert_eq!(a.sleeps, vec![100, 200]);

    let mut b = MockApi { fail_until: 99, fatal_at: Some(1), sleeps: vec![], calls: 0 };
    assert_eq!(fetch_with_backoff(&mut b, 5, 50), Err(FetchFailed::Fatal));
    assert_eq!(b.calls, 2);
    assert_eq!(b.sleeps, vec![50]);

    let mut c = MockApi { fail_until: 99, fatal_at: None, sleeps: vec![], calls: 0 };
    assert_eq!(fetch_with_backoff(&mut c, 3, 50), Err(FetchFailed::Exhausted));
    assert_eq!(c.sleeps, vec![50, 100]);

    let mut d = MockApi { fail_until: 0, fatal_at: None, sleeps: vec![], calls: 0 };
    assert_eq!(fetch_with_backoff(&mut d, 0, 50), Err(FetchFailed::Exhausted));
    assert_eq!(d.calls, 0);
}
