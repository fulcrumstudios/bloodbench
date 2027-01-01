use std::collections::HashMap;
use task_patch::{apply_patch_json, PatchError};

#[test]
fn patch_atomic_cases() {
    let mut doc = HashMap::new();
    doc.insert("a".to_string(), "1".to_string());

    apply_patch_json(
        &mut doc,
        r#"[{"op":"add","key":"b","value":"2"},{"op":"replace","key":"a","value":"10"},{"op":"remove","key":"b","value":""}]"#,
    )
    .unwrap();
    assert_eq!(doc.len(), 1);
    assert_eq!(doc.get("a").map(String::as_str), Some("10"));

    assert_eq!(
        apply_patch_json(&mut doc, r#"[{"op":"add","key":"c","value":"3"},{"op":"replace","key":"nope","value":"x"}]"#),
        Err(PatchError::KeyMissing)
    );
    assert_eq!(doc.len(), 1);
    assert!(!doc.contains_key("c"));
    assert_eq!(apply_patch_json(&mut doc, r#"[{"op":"add","key":"a","value":"dup"}]"#), Err(PatchError::KeyExists));
    assert_eq!(apply_patch_json(&mut doc, r#"[{"op":"move","key":"a","value":"x"}]"#), Err(PatchError::InvalidOp));
    assert_eq!(apply_patch_json(&mut doc, "not json"), Err(PatchError::InvalidJson));
}
