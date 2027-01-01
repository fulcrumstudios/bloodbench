#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LogEntry { pub term: u64, pub cmd: u64 }
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppendReq { pub term: u64, pub prev_log_index: u64, pub prev_log_term: u64, pub entries: Vec<LogEntry>, pub leader_commit: u64 }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AppendResp { pub term: u64, pub success: bool, pub match_index: u64 }
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RaftNode { pub current_term: u64, pub commit_index: u64, pub log: Vec<LogEntry> }

pub fn new_node() -> RaftNode {
    RaftNode { current_term: 0, commit_index: 0, log: Vec::new() }
}

pub fn handle_append_entries(node: &mut RaftNode, req: AppendReq) -> AppendResp {
    if req.term < node.current_term {
        return AppendResp { term: node.current_term, success: false, match_index: 0 };
    }
    if req.term > node.current_term {
        node.current_term = req.term;
    }
    let prev = req.prev_log_index as usize;
    if prev > node.log.len() {
        return AppendResp { term: node.current_term, success: false, match_index: 0 };
    }
    if prev > 0 && node.log[prev - 1].term != req.prev_log_term {
        return AppendResp { term: node.current_term, success: false, match_index: 0 };
    }
    for (k, entry) in req.entries.iter().copied().enumerate() {
        let idx = prev + 1 + k;
        if idx <= node.log.len() {
            if node.log[idx - 1].term != entry.term {
                node.log.truncate(idx - 1);
                node.log.push(entry);
            }
        } else {
            node.log.push(entry);
        }
    }
    let last_new = req.prev_log_index + req.entries.len() as u64;
    if req.leader_commit > node.commit_index {
        let next_commit = req.leader_commit.min(last_new);
        if next_commit > node.commit_index {
            node.commit_index = next_commit;
        }
    }
    AppendResp { term: node.current_term, success: true, match_index: last_new }
}
