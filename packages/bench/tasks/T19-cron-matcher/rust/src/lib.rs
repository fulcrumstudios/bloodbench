#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadCron;

pub fn cron_matches(_expr: &str, _minute: u64, _hour: u64, _dom: u64, _month: u64, _dow: u64) -> Result<bool, BadCron> {
    Err(BadCron)
}
