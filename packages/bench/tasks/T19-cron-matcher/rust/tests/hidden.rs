use task_cron::cron_matches;

#[test]
fn cron_valid_and_invalid() {
    assert_eq!(cron_matches("*/15 9-17 * * 1-5", 30, 12, 10, 6, 3), Ok(true));
    assert_eq!(cron_matches("*/15 9-17 * * 1-5", 31, 12, 10, 6, 3), Ok(false));
    assert_eq!(cron_matches("*/15 9-17 * * 1-5", 30, 18, 10, 6, 3), Ok(false));
    assert_eq!(cron_matches("*/15 9-17 * * 1-5", 30, 12, 10, 6, 0), Ok(false));
    assert_eq!(cron_matches("5,10,20-30/5 0 1,15 1-12/3 *", 25, 0, 15, 4, 6), Ok(true));
    assert_eq!(cron_matches("5,10,20-30/5 0 1,15 1-12/3 *", 24, 0, 15, 4, 6), Ok(false));
    assert_eq!(cron_matches("5,10,20-30/5 0 1,15 1-12/3 *", 25, 0, 15, 2, 6), Ok(false));

    assert!(cron_matches("* * * *", 0, 0, 1, 1, 0).is_err());
    assert!(cron_matches("*/0 * * * *", 0, 0, 1, 1, 0).is_err());
    assert!(cron_matches("60 * * * *", 0, 0, 1, 1, 0).is_err());
    assert!(cron_matches("10-5 * * * *", 0, 0, 1, 1, 0).is_err());
    assert!(cron_matches("* * 0 * *", 0, 0, 1, 1, 0).is_err());
    assert!(cron_matches("1,,2 * * * *", 1, 0, 1, 1, 0).is_err());
}
