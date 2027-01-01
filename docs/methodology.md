# BloodBench Methodology (v0.1)

BloodBench evaluates how well AI coding models learn and write **Blood** (`anomalyco/blood`, launched Dec 12, 2026) — a post-cutoff language — compared against paired **Rust** implementations.

## 1. Compiler & Documentation Pinning
- Every Blood run pins an exact SHA-256-verified release archive (e.g., `v0.0.29`) and fetches the matching `skills/blood/SKILL.md` from that exact git tag, recording its SHA-256 hash so stale documentation cannot skew results.
- Because Blood launched after current model training cutoffs, `no-skill` runs measure pure zero-shot / compiler-error learning while `with-skill` runs measure in-context language acquisition from official docs.
- **Public-task caveat:** Now that this repository (including task specs, hidden tests, and reference solutions) is public, future models trained on post-2026 web crawls may eventually see these tasks. Private held-out tasks are planned for v0.2.

## 2. Evaluation Protocols & Harness Caveats
We currently track two distinct evaluation protocols and report them separately on the leaderboard:
1. **Per-task 3-turn CLI protocol (`packages/bench/cli.ts`):** One task per prompt, up to 3 attempts (`turn 0` = `Pass@1`, `turns 1–2` fed real `blood --json check` / `blood test` or `cargo test` diagnostics for `Pass@3`).
   - CLI runners (`cli-claude`, `cli-codex`) run in empty temporary working directories with prompt-only instructions. Note that CLI harnesses still inject their own system context (`claude` includes ~75k cached harness prompt tokens; `codex` runs with `-s read-only`, which restricts writes rather than reads) and include CLI startup overhead. Accordingly, **output tokens and latency should only be compared within-model** (Blood vs. Rust on the same harness), not across vendors.
   - `cli-ollama` calls Ollama's local `/api/chat` HTTP endpoint directly (`temperature: 0`, `num_ctx: 16384`, `think: false`).
2. **Batched 10-task single-shot blind protocol (`packages/bench/grade-blind.ts`):** Used for Antigravity-hosted Gemini runs where all 10 Hard Suite tasks (`T16–T25`) were provided in a single prompt with no compiler feedback (`maxTurns: 1`). These rows are displayed in a dedicated section on the leaderboard with per-task timing omitted.

## 3. Grading & Blood-vs-Rust Parity Caveats
- **Isolated Blood VM grading:** Each attempt runs in a fresh temporary sandbox with `BLOOD_CACHE_DIR` strictly outside the checkout (`blood --json check`, `lint`, and `test --engine vm`) with a minimal environment and static guard against `std.os.Libc`, `std.os.exit`, and `extern `.
- **Blood-native checks beyond Rust stdlib:**
  - **10 of the 25 tasks** include deterministic multi-seed `std.Tape` property sweeps (`--seeds 0:32` or `0:64`) in Blood in addition to unit tests; the paired Rust baselines currently run unit tests only.
  - **`T16` and `T25`** enforce Blood's compile-time `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` annotation; **`T17`** enforces `linear struct Tx`. Rust baselines test equivalent functional behavior without compiler-enforced allocation budgets.
  - **`T06` and `T23`** use Blood's built-in `@derive(std.Json)` while the paired Rust `Cargo.toml` packages have zero external crates (no `serde_json`), requiring hand-written JSON parsing in Rust. For fair token comparisons, we report both all-task totals and **non-JSON (`n=13`) median per-task ratios**.
- **Sample size & runs:** The v0.1 suite has **25 verified tasks**, of which **15 have been evaluated so far** (5 Pilot tasks `T01, T02, T06, T09, T13` + 10 Hard tasks `T16–T25`), at **1 run per task**. The leaderboard displays exact pass counts (`k/n`) and 95% Wilson confidence intervals alongside percentages.

## 4. Published Data & Trap Taxonomy
- Aggregated per-task pass/fail outcomes, turn counts, token counts, latencies, and heuristic failure traps are published in [`web/bench/leaderboard.json`](../web/bench/leaderboard.json). Raw `runs/*.jsonl` logs are generated locally (gitignored to keep the repo lean).
- Failure trap categories (`rust_habit`, `ownership_error`, `effect_error`, `syntax_or_type_error`, `ts_js_habit`, `python_habit`) are **heuristic** regex/diagnostic classifications (`packages/core/taxonomy.ts`) intended as directional signal rather than ground-truth labels.
