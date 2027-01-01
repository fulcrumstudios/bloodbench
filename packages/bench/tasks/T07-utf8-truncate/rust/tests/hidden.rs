use task_utf8::truncate_utf8;

#[test]
fn utf8_truncation_cases() {
    assert_eq!(truncate_utf8("", 10), "");
    assert_eq!(truncate_utf8("hello", 0), "");
    assert_eq!(truncate_utf8("hello", 3), "hel");
    assert_eq!(truncate_utf8("hello", 10), "hello");
    assert_eq!(truncate_utf8("héllo", 1), "h");
    assert_eq!(truncate_utf8("héllo", 2), "h");
    assert_eq!(truncate_utf8("héllo", 3), "hé");
    assert_eq!(truncate_utf8("🚀🔥✨", 3), "");
    assert_eq!(truncate_utf8("🚀🔥✨", 4), "🚀");
    assert_eq!(truncate_utf8("🚀🔥✨", 7), "🚀");
    assert_eq!(truncate_utf8("🚀🔥✨", 8), "🚀🔥");
    assert_eq!(truncate_utf8("日本語", 2), "");
    assert_eq!(truncate_utf8("日本語", 3), "日");
    assert_eq!(truncate_utf8("日本語", 5), "日");
    assert_eq!(truncate_utf8("日本語", 6), "日本");
}
