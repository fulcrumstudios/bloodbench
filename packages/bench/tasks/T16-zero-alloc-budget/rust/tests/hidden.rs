use task_zero_alloc::sum_kv_field;

#[test]
fn kv_scanner_exact_matches() {
    let sample = "op=get bytes=120 ms=4\nop=put\tmax_bytes=999 bytes=80 bytes=abc\r\nbytes= bytes=50 op=del bytes=-10 extra=1=2";
    assert_eq!(sum_kv_field(sample, "bytes"), 250);
    assert_eq!(sum_kv_field(sample, "ms"), 4);
    assert_eq!(sum_kv_field(sample, "missing"), 0);
    assert_eq!(sum_kv_field(sample, ""), 0);
    assert_eq!(sum_kv_field("", "bytes"), 0);
    assert_eq!(sum_kv_field("a=1 a=2 a=3", "a"), 6);
}
