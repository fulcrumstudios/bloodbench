use task_intervals::{merge_intervals, Interval};

#[test]
fn interval_merge_cases() {
    assert_eq!(merge_intervals(vec![]), vec![]);
    let res = merge_intervals(vec![
        Interval { start: 5, end: 3 },
        Interval { start: 1, end: 3 },
        Interval { start: 8, end: 10 },
        Interval { start: 6, end: 7 },
    ]);
    assert_eq!(
        res,
        vec![
            Interval { start: 1, end: 5 },
            Interval { start: 6, end: 7 },
            Interval { start: 8, end: 10 },
        ]
    );
}
