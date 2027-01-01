use std::sync::mpsc;
use std::thread;
use std::time::Duration;

pub fn hedge_race(primary_ms: u64, replica_ms: u64, timeout_ms: u64) -> &'static str {
    let (tx, rx) = mpsc::channel();
    for (ms, label) in [(primary_ms, "primary"), (replica_ms, "replica"), (timeout_ms, "timeout")] {
        let tx = tx.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(ms));
            let _ = tx.send(label);
        });
    }
    rx.recv().unwrap_or("timeout")
}
