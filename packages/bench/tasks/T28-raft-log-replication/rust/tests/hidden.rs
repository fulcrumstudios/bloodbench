use task_raft::*;

#[test]
fn raft_idempotent_suffix_and_conflict_truncation() {
    let mut node = new_node();
    let e1 = LogEntry { term: 1, cmd: 10 };
    let e2 = LogEntry { term: 1, cmd: 20 };
    let e3 = LogEntry { term: 2, cmd: 30 };
    let r1 = handle_append_entries(&mut node, AppendReq { term: 2, prev_log_index: 0, prev_log_term: 0, entries: vec![e1, e2, e3], leader_commit: 2 });
    assert_eq!(r1, AppendResp { term: 2, success: true, match_index: 3 });
    let r2 = handle_append_entries(&mut node, AppendReq { term: 2, prev_log_index: 0, prev_log_term: 0, entries: vec![e1], leader_commit: 3 });
    assert_eq!(r2, AppendResp { term: 2, success: true, match_index: 1 });
    assert_eq!(node.log.len(), 3);
    assert_eq!(node.commit_index, 2);
    let e2_new = LogEntry { term: 3, cmd: 99 };
    let r3 = handle_append_entries(&mut node, AppendReq { term: 3, prev_log_index: 1, prev_log_term: 1, entries: vec![e2_new], leader_commit: 5 });
    assert_eq!(r3, AppendResp { term: 3, success: true, match_index: 2 });
    assert_eq!(node.log, vec![e1, e2_new]);
    assert_eq!(node.commit_index, 2);

    // Rejection cases: lower term, gap prev_log_index, mismatched prev_log_term
    let low = handle_append_entries(&mut node, AppendReq { term: 2, prev_log_index: 0, prev_log_term: 0, entries: vec![], leader_commit: 2 });
    assert_eq!(low, AppendResp { term: 3, success: false, match_index: 0 });
    let gap = handle_append_entries(&mut node, AppendReq { term: 3, prev_log_index: 5, prev_log_term: 3, entries: vec![], leader_commit: 2 });
    assert!(!gap.success);
    let bad_prev = handle_append_entries(&mut node, AppendReq { term: 4, prev_log_index: 2, prev_log_term: 99, entries: vec![], leader_commit: 2 });
    assert_eq!(bad_prev, AppendResp { term: 4, success: false, match_index: 0 });
    assert_eq!(node.current_term, 4);
    assert_eq!(node.log.len(), 2);
}
