pub struct Ring {
    buf: Vec<u64>,
    cap: usize,
    head: usize,
    count: usize,
}

pub fn new_ring(cap: usize) -> Ring {
    Ring { buf: vec![0; cap], cap, head: 0, count: 0 }
}

pub fn len(r: &Ring) -> usize {
    r.count
}

pub fn is_full(r: &Ring) -> bool {
    r.count == r.cap
}

pub fn peek(r: &Ring) -> Option<u64> {
    if r.count == 0 { None } else { Some(r.buf[r.head]) }
}

pub fn push(r: &mut Ring, val: u64) -> bool {
    if r.count == r.cap {
        return false;
    }
    let tail = (r.head + r.count) % r.cap;
    r.buf[tail] = val;
    r.count += 1;
    true
}

pub fn pop(r: &mut Ring) -> Option<u64> {
    if r.count == 0 {
        return None;
    }
    let v = r.buf[r.head];
    r.head = (r.head + 1) % r.cap;
    r.count -= 1;
    Some(v)
}
