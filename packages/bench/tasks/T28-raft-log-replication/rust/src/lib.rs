#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LogEntry { pub term: u64, pub cmd: u64 }
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppendReq { pub term: u64, pub prev_log_index: u64, pub prev_log_term: u64, pub entries: Vec<LogEntry>, pub leader_commit: u64 }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AppendResp { pub term: u64, pub success: bool, pub match_index: u64 }
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RaftNode { pub current_term: u64, pub commit_index: u64, pub log: Vec<LogEntry> }
pub fn new_node() -> RaftNode { RaftNode { current_term: 0, commit_index: 0, log: vec![] } }
pub fn handle_append_entries(_node: &mut RaftNode, _req: AppendReq) -> AppendResp {
    AppendResp { term: 0, success: false, match_index: 0 }
}
