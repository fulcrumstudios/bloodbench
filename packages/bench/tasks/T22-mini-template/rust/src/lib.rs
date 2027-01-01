use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TplError {
    UnclosedTag { at: usize },
    UnexpectedClose { at: usize },
    EmptyKey { at: usize },
    MissingKey { key: String },
}

pub fn render_template(_tpl: &str, _vars: &HashMap<String, String>) -> Result<String, TplError> {
    Err(TplError::EmptyKey { at: 0 })
}
