#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EvalError {
    DivByZero,
}

pub enum Expr {
    Num(i64),
    Neg(Box<Expr>),
    Add(Box<Expr>, Box<Expr>),
    Sub(Box<Expr>, Box<Expr>),
    Mul(Box<Expr>, Box<Expr>),
    Div(Box<Expr>, Box<Expr>),
}

pub fn eval(_e: &Expr) -> Result<i64, EvalError> {
    Ok(0)
}
