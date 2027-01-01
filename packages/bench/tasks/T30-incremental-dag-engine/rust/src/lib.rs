#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub enum Op { Sum, WeightedSum, Max, Xor }
#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub enum DagError { InvalidNode, NotAnInput, CycleDetected }
#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub struct EngineStats { pub recomputes: u64, pub cache_hits: u64 }
pub struct Engine;
pub fn new_engine() -> Engine { Engine }
pub fn add_input(_eng: &mut Engine, _initial: i64) -> u64 { 0 }
pub fn add_derived(_eng: &mut Engine, _op: Op, _deps: Vec<u64>) -> u64 { 0 }
pub fn set_input(_eng: &mut Engine, _id: u64, _value: i64) -> Result<(), DagError> { Err(DagError::InvalidNode) }
pub fn eval(_eng: &mut Engine, _id: u64) -> Result<i64, DagError> { Err(DagError::InvalidNode) }
pub fn stats(_eng: &Engine) -> EngineStats { EngineStats { recomputes: 0, cache_hits: 0 } }
