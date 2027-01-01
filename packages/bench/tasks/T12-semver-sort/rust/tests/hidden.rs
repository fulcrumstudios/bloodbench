use task_semver::sort_versions;

#[test]
fn semver_sorting_and_validation() {
    let input: Vec<String> = ["1.10.0", "1.2.0", "1.2.0-beta", "1.2.0-alpha", "0.0.29", "0.0.9", "2.0.0"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    assert_eq!(
        sort_versions(input).unwrap(),
        vec!["0.0.9", "0.0.29", "1.2.0-alpha", "1.2.0-beta", "1.2.0", "1.10.0", "2.0.0"]
    );
    assert!(sort_versions(vec!["01.0.0".to_string()]).is_err());
    assert!(sort_versions(vec!["1.2".to_string()]).is_err());
    assert!(sort_versions(vec!["1.2.3-".to_string()]).is_err());
    assert!(sort_versions(vec!["v1.0.0".to_string()]).is_err());
}
