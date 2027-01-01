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

pub fn fetch_with_backoff<A: RemoteApi>(_api: &mut A, _max_attempts: u64, _base_ms: u64) -> Result<String, FetchFailed> {
    Err(FetchFailed::Exhausted)
}
