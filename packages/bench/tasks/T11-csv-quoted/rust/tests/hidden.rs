use task_csv::parse_csv_line;

#[test]
fn csv_valid_cases() {
    assert_eq!(parse_csv_line("").unwrap(), Vec::<String>::new());
    assert_eq!(parse_csv_line("a,b,c").unwrap(), vec!["a", "b", "c"]);
    assert_eq!(parse_csv_line("a,,").unwrap(), vec!["a", "", ""]);
    assert_eq!(parse_csv_line(",").unwrap(), vec!["", ""]);
    assert_eq!(
        parse_csv_line("\"hello, world\",\"he said \"\"hi\"\"\",42").unwrap(),
        vec!["hello, world", "he said \"hi\"", "42"]
    );
    assert_eq!(parse_csv_line("\"\"").unwrap(), vec![""]);
}

#[test]
fn csv_rejects_malformed() {
    assert!(parse_csv_line("\"unclosed").is_err());
    assert!(parse_csv_line("a\"b,c").is_err());
    assert!(parse_csv_line("\"a\"x,b").is_err());
}
