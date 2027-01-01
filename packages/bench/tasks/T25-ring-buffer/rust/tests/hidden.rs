use task_ring::{is_full, len, new_ring, peek, pop, push};

#[test]
fn ring_wraparound_cases() {
    let mut z = new_ring(0);
    assert!(is_full(&z));
    assert!(!push(&mut z, 1));
    assert_eq!(pop(&mut z), None);

    let mut r = new_ring(3);
    assert!(push(&mut r, 10));
    assert!(push(&mut r, 20));
    assert!(push(&mut r, 30));
    assert!(is_full(&r));
    assert!(!push(&mut r, 40));
    assert_eq!(peek(&r), Some(10));
    assert_eq!(pop(&mut r), Some(10));
    assert!(push(&mut r, 40));
    assert_eq!(pop(&mut r), Some(20));
    assert_eq!(pop(&mut r), Some(30));
    assert_eq!(pop(&mut r), Some(40));
    assert_eq!(pop(&mut r), None);
    assert_eq!(len(&r), 0);
}
