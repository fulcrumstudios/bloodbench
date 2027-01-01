#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub enum Op { Sum, WeightedSum, Max, Xor }
#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub enum DagError { InvalidNode, NotAnInput, CycleDetected }
#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub struct EngineStats { pub recomputes: u64, pub cache_hits: u64 }

struct Node { is_input: bool, op: Op, deps: Vec<u64>, value: i64, dirty: bool }
pub struct Engine { nodes: Vec<Node>, recomputes: u64, cache_hits: u64 }

pub fn new_engine() -> Engine { Engine { nodes: Vec::new(), recomputes: 0, cache_hits: 0 } }
pub fn add_input(eng: &mut Engine, initial: i64) -> u64 {
    let id = eng.nodes.len() as u64;
    eng.nodes.push(Node { is_input: true, op: Op::Sum, deps: vec![], value: initial, dirty: false });
    id
}
pub fn add_derived(eng: &mut Engine, op: Op, deps: Vec<u64>) -> u64 {
    let id = eng.nodes.len() as u64;
    eng.nodes.push(Node { is_input: false, op, deps, value: 0, dirty: true });
    id
}
pub fn set_input(eng: &mut Engine, id: u64, value: i64) -> Result<(), DagError> {
    let idx = id as usize;
    if idx >= eng.nodes.len() { return Err(DagError::InvalidNode); }
    if !eng.nodes[idx].is_input { return Err(DagError::NotAnInput); }
    if eng.nodes[idx].value == value { return Ok(()); }
    eng.nodes[idx].value = value;
    let n = eng.nodes.len();
    let mut visited = vec![false; n];
    let mut q = vec![id];
    visited[idx] = true;
    let mut head = 0;
    while head < q.len() {
        let cur = q[head];
        head += 1;
        for i in 0..n {
            if !visited[i] && !eng.nodes[i].is_input && eng.nodes[i].deps.contains(&cur) {
                visited[i] = true;
                eng.nodes[i].dirty = true;
                q.push(i as u64);
            }
        }
    }
    Ok(())
}
fn eval_inner(eng: &mut Engine, id: u64, visiting: &mut [bool]) -> Result<i64, DagError> {
    let idx = id as usize;
    if idx >= eng.nodes.len() { return Err(DagError::InvalidNode); }
    if eng.nodes[idx].is_input { return Ok(eng.nodes[idx].value); }
    if !eng.nodes[idx].dirty {
        eng.cache_hits += 1;
        return Ok(eng.nodes[idx].value);
    }
    if visiting[idx] { return Err(DagError::CycleDetected); }
    visiting[idx] = true;
    let deps = eng.nodes[idx].deps.clone();
    let mut vals = Vec::with_capacity(deps.len());
    for d in deps {
        vals.push(eval_inner(eng, d, visiting)?);
    }
    visiting[idx] = false;
    let out = if vals.is_empty() { 0 } else {
        match eng.nodes[idx].op {
            Op::Sum => vals.iter().sum(),
            Op::WeightedSum => vals.iter().enumerate().map(|(k, &v)| (k as i64 + 1) * v).sum(),
            Op::Max => *vals.iter().max().unwrap(),
            Op::Xor => vals.iter().fold(0, |a, &b| a ^ b),
        }
    };
    eng.nodes[idx].value = out;
    eng.nodes[idx].dirty = false;
    eng.recomputes += 1;
    Ok(out)
}
pub fn eval(eng: &mut Engine, id: u64) -> Result<i64, DagError> {
    if id as usize >= eng.nodes.len() { return Err(DagError::InvalidNode); }
    let mut visiting = vec![false; eng.nodes.len()];
    eval_inner(eng, id, &mut visiting)
}
pub fn stats(eng: &Engine) -> EngineStats { EngineStats { recomputes: eng.recomputes, cache_hits: eng.cache_hits } }
