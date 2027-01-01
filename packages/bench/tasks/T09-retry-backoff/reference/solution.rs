#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApiError {
    Transient,
    Fatal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FetchFailed {
    Fatal,
    Exhausted,
}

pub trait RemoteApi {
    fn call(&mut self, attempt: u64) -> Result<String, ApiError>;
    fn sleep_ms(&mut self, ms: u64);
}

pub fn fetch_with_backoff<A: RemoteApi>(api: &mut A, max_attempts: u64, base_ms: u64) -> Result<String, FetchFailed> {
    if max_attempts == 0 {
        return Err(FetchFailed::Exhausted);
    }
    let mut delay = base_ms;
    for attempt in 0..max_attempts {
        match api.call(attempt) {
            Ok(v) => return Ok(v),
            Err(ApiError::Fatal) => return Err(FetchFailed::Fatal),
            Err(ApiError::Transient) => {
                if attempt + 1 < max_attempts {
                    api.sleep_ms(delay);
                    delay *= 2;
                }
            }
        }
    }
    Err(FetchFailed::Exhausted)
}
