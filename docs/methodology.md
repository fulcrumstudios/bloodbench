# BloodBench Methodology (v0.1)

BloodBench is designed to survive public scrutiny on Hacker News, X, and AI research forums:

1. **Zero-Contamination Guarantee:** Blood (`anomalyco/blood`) launched Dec 12, 2026. Every run pins an exact SHA-256-verified compiler release (`v0.0.29`, etc.) AND the exact matching `SKILL.md` from that release tag (recording its SHA-256) to prevent stale-documentation bias (`anomalyco/blood#3980`).
2. **Paired Conditions:** Every model can be evaluated under:
   - `no-skill` (raw zero-shot) vs. `with-skill` (given pinned `SKILL.md`),
   - `turn 0` (Pass@1 one-shot) vs. `turn 1..3` (fed real `blood --json check` / `blood test` diagnostics),
   - `blood` vs. `rust` (identical task spec & hidden tests in Rust `cargo test` for apples-to-apples token/cost/pass comparisons).
3. **Adversarial Blood-Native Grading:**
   - Isolated sandbox per attempt (`BLOOD_CACHE_DIR` strictly outside checkout).
   - Static capability guard forbidding unauthorized `std.os.Libc` / `extern` escapes.
   - Deterministic `std.sys.MemFs`, `std.tasks.Tasks.Deterministic`, and `std.Tape` property-based tests (with shrinking) run in Blood's BIR VM (`--engine vm`) — zero Docker required.
   - Both unit tests (default run) AND multi-seed property sweeps (`--seeds 0:32`) are executed and required to pass.
4. **Full Transparency:** Every run writes raw prompts, extracted solutions, full compiler diagnostics, token counts, cost, and trap classifications (`rust_habit`, `ownership_error`, `effect_error`, `logic_or_property_fail`, etc.) to `runs/*.jsonl`.
