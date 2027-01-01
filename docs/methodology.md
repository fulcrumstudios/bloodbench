# BloodBench Methodology (v0.2)

BloodBench evaluates how well AI coding models learn and write **Blood** (`anomalyco/blood`, launched Dec 12, 2026) — a post-cutoff systems language — compared against paired **Rust** implementations.

## 1. Compiler & Documentation Pinning
- Every Blood benchmark run in v0.2 is pinned to an exact SHA-256-verified release archive (`v0.0.29`, while Blood Repro also pre-bakes newer releases such as `v0.0.30`) and fetches the matching `skills/blood/SKILL.md` from that exact git tag, recording its SHA-256 hash so stale documentation cannot skew results. All 30 Blood task manifests pin `toolchain: "0.0.29"`.
- Because Blood launched after current model training cutoffs, `no-skill` runs measure pure zero-shot / compiler-error learning while `with-skill` runs measure in-context language acquisition from official docs.
- **Public-task caveat:** Now that this repository (including task specs, hidden tests, and reference solutions) is public, future models trained on post-2026 web crawls may eventually see these tasks. Private held-out tasks and multi-run variance sweeps are planned for v0.3.

## 2. Evaluation Protocols & Harness Caveats
We track two distinct evaluation protocols and display them in separate tables on the leaderboard:
1. **Per-task 3-turn CLI protocol (`packages/bench/cli.ts`):** One task per prompt, up to 3 attempts (`turn 0` = `Pass@1`, `turns 1–2` fed real `blood --json check` / `blood test` or `cargo test` diagnostics for `Pass@3`).
   - CLI runners (`cli-claude`, `cli-codex`) run in empty temporary working directories with prompt-only instructions. Note that CLI harnesses still inject their own system context (`claude` includes ~75k cached harness prompt tokens; `codex` runs with `-s read-only`, which restricts writes rather than reads) and include CLI startup overhead. Accordingly, **output tokens and latency should only be compared within-model** (Blood vs. Rust on the same harness), not across vendors.
   - `cli-ollama` calls Ollama's local `/api/chat` HTTP endpoint directly (`temperature: 0`, `num_ctx: 16384`, `think: false`).
2. **Batched single-shot blind protocol (`packages/bench/grade-blind.ts`):** Used for Antigravity-hosted Gemini runs where Hard Suite (`T16–T25`) was evaluated as a 10-task batch and Frontier Suite (`T26–T30`) as a 5-task batch in a single blind prompt with no compiler feedback (`maxTurns: 1`). Note that blind isolation in this protocol rests on prompt instructions rather than OS-level sandboxing. These rows are displayed in a dedicated section with per-task timing and token counts omitted.

## 3. Grading & Blood-vs-Rust Parity Caveats
- **Isolated Blood VM grading:** Each attempt runs in a fresh temporary sandbox with `BLOOD_CACHE_DIR` strictly outside the checkout (`blood --json check`, `lint`, and `test --engine vm`), minimal environment variables, and static guards against `std.os.Libc`, `std.os.exit`, and `extern `.
- **Blood-native checks beyond Rust stdlib:**
  - **14 of the 30 tasks** include deterministic multi-seed `std.Tape` property sweeps (`--seeds 0:32` or `0:64`) in Blood in addition to unit tests; paired Rust baselines currently run deterministic unit tests only.
  - **`T16`, `T25`, `T27`, and `T29`** enforce Blood's `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` annotation (enforced at runtime by Blood's BIR VM, raising `heap_budget_exceeded` on violation, and statically verified present by `requiredPatterns`); **`T17`** statically enforces `linear struct Tx`; **`T27`** additionally enforces `@overflow(wrap)`. Rust baselines test equivalent functional behavior without VM-enforced allocation budgets.
  - **`T06` and `T23`** use Blood's built-in `@derive(std.Json)` while paired Rust `Cargo.toml` packages have zero external crates (no `serde_json`), requiring hand-written JSON parsing in Rust. For fair token comparisons, we report both all-30 totals and **28 non-JSON median per-task ratios**.
- **Sample size & runs:** The v0.2 suite has **30 verified dual tasks**, all **30/30 evaluated** across both Blood (`with-skill`) and Rust on flagship models (`230` total evaluations across `8` models), at **1 run per task**. The leaderboard displays exact pass counts (`k/n`) and 95% Wilson confidence intervals alongside percentages.

## 4. Published Data & Trap Taxonomy
- Aggregated per-task pass/fail outcomes, turn counts, token counts, latencies, and heuristic failure traps are published in [`web/bench/leaderboard.json`](../web/bench/leaderboard.json). Raw `runs/*.jsonl` logs are generated locally (gitignored to keep the repo lean).
- Failure trap categories (`rust_habit`, `ownership_error`, `effect_error`, `syntax_or_type_error`, `ts_js_habit`, `python_habit`) are **heuristic** regex/diagnostic classifications (`packages/core/taxonomy.ts`) intended as directional signal rather than ground-truth labels.
