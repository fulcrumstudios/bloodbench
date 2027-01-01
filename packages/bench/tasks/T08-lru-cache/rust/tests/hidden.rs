use task_lru::{get, len, new_lru, put};

#[test]
fn lru_eviction_and_refresh() {
    let mut z = new_lru(0);
    put(&mut z, "a", 1);
    assert_eq!(len(&z), 0);
    assert_eq!(get(&mut z, "a"), None);

    let mut c = new_lru(2);
    put(&mut c, "a", 10);
    put(&mut c, "b", 20);
    assert_eq!(len(&c), 2);
    assert_eq!(get(&mut c, "a"), Some(10));
    put(&mut c, "c", 30);
    assert_eq!(get(&mut c, "b"), None);
    assert_eq!(get(&mut c, "a"), Some(10));
    assert_eq!(get(&mut c, "c"), Some(30));

    put(&mut c, "a", 11);
    put(&mut c, "d", 40);
    assert_eq!(get(&mut c, "c"), None);
    assert_eq!(get(&mut c, "a"), Some(11));
    assert_eq!(get(&mut c, "d"), Some(40));
}
