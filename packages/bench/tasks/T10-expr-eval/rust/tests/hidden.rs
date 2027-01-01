use task_expr::{eval, EvalError, Expr};

fn n(v: i64) -> Box<Expr> {
    Box::new(Expr::Num(v))
}

#[test]
fn expr_eval_nested_and_div_zero() {
    let tree = Expr::Div(
        Box::new(Expr::Neg(Box::new(Expr::Sub(
            Box::new(Expr::Mul(Box::new(Expr::Add(n(10), n(5))), n(2))),
            n(4),
        )))),
        n(2),
    );
    assert_eq!(eval(&tree), Ok(-13));

    let bad = Expr::Div(n(42), Box::new(Expr::Sub(n(7), n(7))));
    assert_eq!(eval(&bad), Err(EvalError::DivByZero));
}
