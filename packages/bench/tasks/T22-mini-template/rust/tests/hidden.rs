use std::collections::HashMap;
use task_tpl::{render_template, TplError};

#[test]
fn template_cases() {
    let mut vars = HashMap::new();
    vars.insert("name".to_string(), "Blood".to_string());
    vars.insert("ver".to_string(), "0.0.29".to_string());

    assert_eq!(render_template("Hello {{ name }} v{{ver}}!", &vars), Ok("Hello Blood v0.0.29!".to_string()));
    assert_eq!(render_template("Literal \\{{name\\}} and {{name}}", &vars), Ok("Literal {{name}} and Blood".to_string()));
    assert_eq!(render_template("Single {brace} ok", &vars), Ok("Single {brace} ok".to_string()));
    assert_eq!(render_template("Hi {{missing}}", &vars), Err(TplError::MissingKey { key: "missing".to_string() }));
    assert_eq!(render_template("Hi {{  }}", &vars), Err(TplError::EmptyKey { at: 3 }));
    assert_eq!(render_template("Hi {{oops", &vars), Err(TplError::UnclosedTag { at: 3 }));
    assert_eq!(render_template("Hi }}", &vars), Err(TplError::UnexpectedClose { at: 3 }));
}
