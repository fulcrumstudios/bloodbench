#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Interval {
    pub start: i64,
    pub end: i64,
}

pub fn merge_intervals(intervals: Vec<Interval>) -> Vec<Interval> {
    if intervals.is_empty() {
        return vec![];
    }
    let mut norm: Vec<Interval> = intervals
        .into_iter()
        .map(|iv| if iv.start <= iv.end { iv } else { Interval { start: iv.end, end: iv.start } })
        .collect();
    norm.sort_by_key(|iv| (iv.start, iv.end));
    let mut out = Vec::new();
    let mut cur = norm[0];
    for nxt in norm.into_iter().skip(1) {
        if nxt.start <= cur.end {
            if nxt.end > cur.end {
                cur.end = nxt.end;
            }
        } else {
            out.push(cur);
            cur = nxt;
        }
    }
    out.push(cur);
    out
}
