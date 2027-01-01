use task_topo::{topo_sort, Edge, GraphError};

#[test]
fn topo_sort_lex_smallest_and_errors() {
    assert_eq!(topo_sort(0, vec![]), Ok(vec![]));
    let order = topo_sort(
        6,
        vec![
            Edge { from: 5, to: 2 },
            Edge { from: 5, to: 0 },
            Edge { from: 4, to: 0 },
            Edge { from: 4, to: 1 },
            Edge { from: 2, to: 3 },
            Edge { from: 3, to: 1 },
            Edge { from: 5, to: 2 },
        ],
    );
    assert_eq!(order, Ok(vec![4, 5, 0, 2, 3, 1]));
    assert_eq!(
        topo_sort(3, vec![Edge { from: 0, to: 1 }, Edge { from: 1, to: 2 }, Edge { from: 2, to: 0 }]),
        Err(GraphError::CycleDetected)
    );
    assert_eq!(topo_sort(2, vec![Edge { from: 1, to: 1 }]), Err(GraphError::CycleDetected));
    assert_eq!(topo_sort(2, vec![Edge { from: 0, to: 5 }]), Err(GraphError::InvalidNode));
}
