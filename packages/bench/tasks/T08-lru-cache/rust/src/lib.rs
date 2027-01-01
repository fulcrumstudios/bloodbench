pub struct LruCache {
    _cap: usize,
}

pub fn new_lru(capacity: usize) -> LruCache {
    LruCache { _cap: capacity }
}

pub fn len(_cache: &LruCache) -> usize {
    0
}

pub fn get(_cache: &mut LruCache, _key: &str) -> Option<u64> {
    None
}

pub fn put(_cache: &mut LruCache, _key: &str, _val: u64) {}
