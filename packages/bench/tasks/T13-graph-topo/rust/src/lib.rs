#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Edge {
    pub from: usize,
    pub to: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GraphError {
    InvalidNode,
    CycleDetected,
}

pub fn topo_sort(_num_nodes: usize, _edges: Vec<Edge>) -> Result<Vec<usize>, GraphError> {
    Err(GraphError::CycleDetected)
}
