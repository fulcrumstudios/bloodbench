#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CsvError {
    pub at: usize,
}

pub fn parse_csv_line(_line: &str) -> Result<Vec<String>, CsvError> {
    Err(CsvError { at: 0 })
}
