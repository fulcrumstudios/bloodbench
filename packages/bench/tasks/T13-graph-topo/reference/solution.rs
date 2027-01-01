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

pub fn topo_sort(num_nodes: usize, edges: Vec<Edge>) -> Result<Vec<usize>, GraphError> {
    for e in &edges {
        if e.from >= num_nodes || e.to >= num_nodes {
            return Err(GraphError::InvalidNode);
        }
    }
    let mut indeg = vec![0usize; num_nodes];
    let mut adj = vec![Vec::new(); num_nodes];
    for e in edges {
        adj[e.from].push(e.to);
        indeg[e.to] += 1;
    }
    let mut used = vec![false; num_nodes];
    let mut out = Vec::with_capacity(num_nodes);
    for _ in 0..num_nodes {
        let Some(u) = (0..num_nodes).find(|&i| !used[i] && indeg[i] == 0) else {
            return Err(GraphError::CycleDetected);
        };
        used[u] = true;
        out.push(u);
        for &v in &adj[u] {
            indeg[v] -= 1;
        }
    }
    Ok(out)
}
