pub struct Ring { _cap: usize }
pub fn new_ring(cap: usize) -> Ring { Ring { _cap: cap } }
pub fn len(_r: &Ring) -> usize { 0 }
pub fn is_full(_r: &Ring) -> bool { true }
pub fn peek(_r: &Ring) -> Option<u64> { None }
pub fn push(_r: &mut Ring, _val: u64) -> bool { false }
pub fn pop(_r: &mut Ring) -> Option<u64> { None }
