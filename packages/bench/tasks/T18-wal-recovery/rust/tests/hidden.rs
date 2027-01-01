use task_wal::{append_del, append_set, replay_wal};

#[test]
fn wal_recovery_cases() {
    let mut log = Vec::new();
    append_set(&mut log, "k1", "v1");
    append_set(&mut log, "k2", "v2");
    let good_len = log.len();
    append_set(&mut log, "k1", "updated");
    append_del(&mut log, "k2");

    let full = replay_wal(&log);
    assert_eq!(full.len(), 1);
    assert_eq!(full.get("k1").map(String::as_str), Some("updated"));

    let partial = replay_wal(&log[..good_len + 3]);
    assert_eq!(partial.len(), 2);
    assert_eq!(partial.get("k1").map(String::as_str), Some("v1"));
    assert_eq!(partial.get("k2").map(String::as_str), Some("v2"));

    let mut bad = log.clone();
    bad[good_len + 1] ^= 0xFF;
    let recovered = replay_wal(&bad);
    assert_eq!(recovered.len(), 2);
    assert_eq!(recovered.get("k1").map(String::as_str), Some("v1"));
}
