use task_bucket::{available, new_bucket, take};

#[test]
fn token_bucket_exact_fractional_refill() {
    let mut b = new_bucket(10, 5, 1000);
    assert_eq!(available(&mut b, 1000), 10);
    assert!(take(&mut b, 1000, 10));
    assert_eq!(available(&mut b, 1000), 0);
    assert_eq!(available(&mut b, 1100), 0);
    assert_eq!(available(&mut b, 1200), 1);
    assert!(take(&mut b, 1200, 1));
    assert!(!take(&mut b, 1200, 1));
    assert_eq!(available(&mut b, 500), 0);
    assert_eq!(available(&mut b, 10000), 10);
    assert!(take(&mut b, 10000, 10));
    assert_eq!(available(&mut b, 10199), 0);
    assert_eq!(available(&mut b, 10200), 1);
}
