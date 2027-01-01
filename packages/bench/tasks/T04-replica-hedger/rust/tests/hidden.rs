use task_hedge::hedge_race;

#[test]
fn hedge_picks_fastest() {
    assert_eq!(hedge_race(10, 80, 160), "primary");
    assert_eq!(hedge_race(80, 10, 160), "replica");
    assert_eq!(hedge_race(160, 120, 10), "timeout");
}
