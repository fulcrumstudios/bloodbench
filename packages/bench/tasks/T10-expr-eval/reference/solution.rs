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

pub fn eval(e: &Expr) -> Result<i64, EvalError> {
    match e {
        Expr::Num(v) => Ok(*v),
        Expr::Neg(inner) => Ok(-eval(inner)?),
        Expr::Add(a, b) => Ok(eval(a)? + eval(b)?),
        Expr::Sub(a, b) => Ok(eval(a)? - eval(b)?),
        Expr::Mul(a, b) => Ok(eval(a)? * eval(b)?),
        Expr::Div(a, b) => {
            let lhs = eval(a)?;
            let rhs = eval(b)?;
            if rhs == 0 {
                return Err(EvalError::DivByZero);
            }
            Ok(lhs / rhs)
        }
    }
}
