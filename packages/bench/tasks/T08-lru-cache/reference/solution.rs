pub struct LruCache {
    cap: usize,
    entries: Vec<(String, u64)>,
}

pub fn new_lru(capacity: usize) -> LruCache {
    LruCache { cap: capacity, entries: Vec::with_capacity(capacity) }
}

pub fn len(cache: &LruCache) -> usize {
    cache.entries.len()
}

pub fn get(cache: &mut LruCache, key: &str) -> Option<u64> {
    let pos = cache.entries.iter().position(|(k, _)| k == key)?;
    let entry = cache.entries.remove(pos);
    let val = entry.1;
    cache.entries.push(entry);
    Some(val)
}

pub fn put(cache: &mut LruCache, key: &str, val: u64) {
    if cache.cap == 0 {
        return;
    }
    if let Some(pos) = cache.entries.iter().position(|(k, _)| k == key) {
        cache.entries.remove(pos);
        cache.entries.push((key.to_string(), val));
        return;
    }
    if cache.entries.len() == cache.cap {
        cache.entries.remove(0);
    }
    cache.entries.push((key.to_string(), val));
}
