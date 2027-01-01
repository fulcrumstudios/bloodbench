use task_json::{boost_event_score, encode_event};

#[test]
fn json_event_roundtrip_and_validation() {
    let s1 = boost_event_score(r#"{"id": 7, "kind": "click", "score": 10}"#, 5).unwrap();
    assert_eq!(s1, 15);

    let encoded = encode_event(99, "purchase", 250);
    let s2 = boost_event_score(&encoded, 50).unwrap();
    assert_eq!(s2, 300);

    assert!(boost_event_score("not json", 1).is_err());
    assert!(boost_event_score(r#"{"id":1,"kind":"","score":2}"#, 1).is_err());
    assert!(boost_event_score(r#"{"id":1,"kind":"ok"}"#, 1).is_err());
}
