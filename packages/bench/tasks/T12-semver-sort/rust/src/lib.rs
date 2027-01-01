#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BadSemver;

pub fn sort_versions(_versions: Vec<String>) -> Result<Vec<String>, BadSemver> {
    Err(BadSemver)
}
