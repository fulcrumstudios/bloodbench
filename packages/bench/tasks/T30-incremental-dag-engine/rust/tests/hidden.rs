use task_dag::*;

#[test]
fn dag_diamond_cache_and_cycles() {
    let mut eng = new_engine();
    let a = add_input(&mut eng, 10);
    let b = add_input(&mut eng, 20);
    let c = add_input(&mut eng, 5);
    let left = add_derived(&mut eng, Op::Sum, vec![a, b]);
    let right = add_derived(&mut eng, Op::WeightedSum, vec![b, c]);
    let top = add_derived(&mut eng, Op::Sum, vec![left, right]);

    assert_eq!(eval(&mut eng, top), Ok(60));
    assert_eq!(stats(&eng), EngineStats { recomputes: 3, cache_hits: 0 });
    assert_eq!(eval(&mut eng, top), Ok(60));
    assert_eq!(stats(&eng), EngineStats { recomputes: 3, cache_hits: 1 });
    set_input(&mut eng, a, 10).unwrap();
    assert_eq!(eval(&mut eng, top), Ok(60));
    assert_eq!(stats(&eng), EngineStats { recomputes: 3, cache_hits: 2 });
    set_input(&mut eng, a, 15).unwrap();
    assert_eq!(eval(&mut eng, top), Ok(65));
    assert_eq!(stats(&eng), EngineStats { recomputes: 5, cache_hits: 3 });

    let mut cyc = new_engine();
    let d1 = add_derived(&mut cyc, Op::Sum, vec![1]);
    let _d2 = add_derived(&mut cyc, Op::Sum, vec![0]);
    assert_eq!(eval(&mut cyc, d1), Err(DagError::CycleDetected));
    assert_eq!(eval(&mut cyc, 99), Err(DagError::InvalidNode));
    assert_eq!(set_input(&mut cyc, d1, 5), Err(DagError::NotAnInput));
    assert_eq!(set_input(&mut cyc, 99, 5), Err(DagError::InvalidNode));
}
