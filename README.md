# BloodBench & Blood Repro

> **Live BloodBench Leaderboard:** https://fulcrumstudios.github.io/bloodbench/
> **Live Blood Repro Workbench:** https://blood-repro.fly.dev/
> **Methodology & Caveats:** [docs/methodology.md](./docs/methodology.md) · **Launch Pack:** [docs/launch-pack.md](./docs/launch-pack.md)

Dual developer & research suite for the [Blood](https://github.com/anomalyco/blood) programming language by [Fulcrum Studios](https://github.com/fulcrumstudios).

Both tools share a zero-dependency Node.js (`>=22.6`) core (`packages/core`) that downloads, SHA-256 verifies, and caches official Blood compiler releases (`v0.0.19`–`v0.0.29+`) alongside their exact pinned `SKILL.md` and `api-diff.txt`, executing code in isolated BIR VM sandboxes with zero Docker and zero native C toolchain required.

---

## 1. BloodBench (`packages/bench`)
Multi-model coding benchmark & Blood-vs-Rust comparison for a post-cutoff language (`Blood v0.0.29`, launched Dec 12, 2026).

**Headline v0.2 finding:** *Across 30 matched frontier evaluations (`T01, T02, T06, T09, T13` + Hard `T16–T25`), release-pinned `SKILL.md` lifted one-shot `Pass@1` from **3/30 (10.0%)** to **30/30 (100%)** (and `Pass@3` from **12/30 (40.0%)** to **30/30**), while 9B–12B local models scored **4/5 (80%) Pass@3 in Rust** vs. **0/5 (0%) in Blood** (`n=5` Pilot tasks per model) even with `SKILL.md`.*

- **30 verified dual Blood (`v0.0.29`) + Rust (`cargo test`) tasks — 30/30 evaluated** (`230` total evaluations across `8` models, 1 run/task):
  - **Core Suite (`T01–T15`):** ownership/bytes, typed `service`/`needs`/`layer` effects, `std.Tape` property shrinking, structured concurrency (`race` + `Tasks.Deterministic`), typed enum errors, `@derive(std.Json)`, UTF-8 slicing, bounded LRU cache, multi-service retry backoff, recursive `Box<Expr>` ASTs, CSV parsing, SemVer sorting, graph topological sort, interval merging, and circuit breakers.
  - **Hard Suite (`T16–T25`):** `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` zero-alloc byte scanner & circular ring buffer, `linear struct Tx` mandatory consumption, `@overflow(wrap)` FNV-1a WAL recovery with 32-seed truncation testing, POSIX cron matcher, POSIX path canonicalization, exact-integer fractional token bucket, template engine with rich error payloads, `@derive(std.Json)` atomic JSON patch rollback, and a multi-file order book matcher.
  - **Frontier Suite (`T26–T30`):** 3-service LIFO compensation saga (`services.blood`), strict `v0.0.29` `@budget` + `@overflow(wrap)` binary codec migration, multi-file Raft Figure 2 `AppendEntries` log replication (`protocol.blood` + 64-seed safety oracle), zero-alloc stack bytecode VM (`@budget` + 64-seed fuzzing), and Salsa-style incremental dependency DAG memoization engine (64-seed differential oracle).

### v0.2 Sweep Results (230 Graded Evaluations · 30/30 Tasks · 1 Run/Task)

#### Primary Protocol — Per-Task Prompts (Up to 3 Turns)
*Token and time columns include vendor CLI harness / reasoning overhead — compare within-model only (Blood vs. Rust).*

| Model | Mode | Tasks | Pass@1 | Pass@3 | Avg Out Tok* | Avg Time* | Top Heuristic Traps |
|---|---|---:|---:|---:|---:|---:|---|
| **GPT-6.3-Astra** | Blood `with-skill` | 30 (All `T01–T30`) | **28/30 (93.3%)** | **30/30 (100%)** | 573 | 17.5s | `effect_error` (1), `syntax_or_type_error` (1) |
| **GPT-6.3-Astra** | Rust (stdlib only) | 30 (All `T01–T30`) | 30/30 (100%) | 30/30 (100%) | 549 | 16.1s | none |
| **Claude Opus 5.6** | Blood `with-skill` | 30 (All `T01–T30`) | **28/30 (93.3%)** | **30/30 (100%)** | 1,919 | 19.9s | `effect_error` (1), `syntax_or_type_error` (1) |
| **Claude Opus 5.6** | Rust (stdlib only) | 30 (All `T01–T30`) | 30/30 (100%) | 30/30 (100%) | 1,305 | 12.8s | none |
| **Claude Sonnet 5.6** | Blood `with-skill` | 15 (Hard + Frontier) | **15/15 (100%)** | **15/15 (100%)** | 2,088 | 17.5s | none |
| **GPT-6.2-Sol** | Blood `with-skill` | 15 (Hard + Frontier) | **13/15 (86.7%)** | **15/15 (100%)** | 657 | 18.6s | `syntax_or_type_error` (2) |
| **Claude Opus 5.6** | Blood `no-skill` | 15 (5 Pilot + 10 Hard) | **2/15 (13.3%)** | **7/15 (46.7%)** | 3,719 | 39.7s | `rust_habit` (21), `syntax_or_type_error` (7), `effect_error` (3) |
| **GPT-6.3-Astra** | Blood `no-skill` | 15 (5 Pilot + 10 Hard) | **1/15 (6.7%)** | **5/15 (33.3%)** | 1,485 | 43.1s | `rust_habit` (22), `syntax_or_type_error` (9), `effect_error` (2) |
| **gemma4:12b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 4/5 / **0/5** | 4/5 / **0/5** | 681 / 5,407 | 5.4s / 45.2s | `syntax_or_type_error` (7), `rust_habit` (6) |
| **qwen3.5:9b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 2/5 / **0/5** | 4/5 / **0/5** | 2,452 / 1,444 | 33.0s / 22.8s | `rust_habit` (9), `effect_error` (6) |

#### Separate Protocol — Batched Single-Shot Blind (5–10 Tasks per Prompt)
*Evaluated via `packages/bench/grade-blind.ts` with no compiler feedback; per-task latency and tokens are intentionally omitted.*

| Model | Mode | Tasks | Pass@1 (1-shot) |
|---|---|---:|---:|
| **Gemini 4 Neon High** | Blood `with-skill` | 15 (Hard 10-batch + Frontier 5-batch) | **15/15 (100%)** |
| **Gemini 4 Carbon High** | Blood `with-skill` | 15 (Hard 10-batch + Frontier 5-batch) | **15/15 (100%)** |

#### Blood vs. Rust Output Token Parity (Within-Model Breakdown, `n = 30`)
Because `T06` and `T23` leverage Blood's built-in `@derive(std.Json)` whereas the stdlib-only Rust baselines hand-write JSON parsing (no `serde_json`), we report both all-30 totals and **28 non-JSON** per-task medians:
- **GPT-6.3-Astra:** `1.04×` pooled across all 30 tasks; **`1.10×` median per-task** (`1.29×` pooled, `1.24×` wall time) across the **28 non-JSON tasks**.
- **Claude Opus 5.6:** `1.47×` pooled across all 30 tasks; **`1.67×` median per-task** (`1.77×` pooled, `1.74×` wall time) across the **28 non-JSON tasks**.
- **Where frontier models still slip on Turn 1 (even with `SKILL.md`):** Both Opus 5.6 and GPT-6.3-Astra missed `T04-replica-hedger` (`race` + `Tasks.Deterministic` `effect_error`) on Turn 1 before self-repairing on Turn 2; Opus also missed `T10-expr-eval` and Astra missed `T12-semver-sort` before passing on Turn 2. Across all failed Blood turns (`103` heuristic trap hits), **`rust_habit` (58)** is the largest category (`56%`), followed by `syntax_or_type_error` (27) and `effect_error` (18). See [docs/methodology.md](./docs/methodology.md) for full caveats and the v0.2 `taxonomy.ts` correction.

```powershell
# Verify all 30 reference solutions (Blood v0.0.29 + Rust) and confirm starter stubs fail
npm run bench:verify

# List all 30 benchmark tasks
npm run bench -- list-tasks

# Run a model across Blood + Rust and rebuild the interactive leaderboard (web/bench/index.html)
npm run bench -- run --model cli-claude:claude-opus-5-6 --lang both --condition with-skill --max-turns 3
npm run bench:site
```

---

## 2. Blood Repro (`packages/repro`)
*"One link. Every Blood version."* — Multi-version compiler matrix, regression bisector, `api-diff.txt` cross-checker, delta-debugging shrinker, and 1-click GitHub issue formatter.

- **Hosted Workbench:** https://blood-repro.fly.dev/ (pre-baked with Blood `v0.0.21`–`v0.0.30`, persistent encrypted Fly volume for permalinks, async non-blocking BIR VM execution, scale-to-zero auto-stop).

```powershell
# Run end-to-end Core + Blood Repro test suite (live across cached releases)
npm test

# Compare a Blood file across compiler releases
npm run repro -- matrix --file example.blood --versions v0.0.28,v0.0.29

# Generate a ready-to-paste anomalyco/blood GitHub Issue repro
npm run repro -- issue --file example.blood --versions v0.0.28,v0.0.29

# Delta-shrink a failing snippet while preserving its error or version disagreement
npm run repro -- shrink --file example.blood --bad v0.0.29 --good v0.0.28

# Launch the interactive web workbench locally (http://127.0.0.1:4317)
npm run repro:serve
```

## CI, Automated Release Watcher & Deployment
- **CI (`.github/workflows/ci.yml`):** SHA-pinned GitHub Actions verifying Core + Repro tests (`npm test`) and all 30 Blood + Rust reference tasks (`npm run bench:verify`).
- **Blood Security Scan (`.github/workflows/blood-scan.yml`):** Runs `hashgraph-online/blood-scanner` on every push and PR.
- **Static Leaderboard (`.github/workflows/pages.yml`):** Auto-deploys `web/bench/` to GitHub Pages on push to `main`.
- **Auto-Release Watcher (`.github/workflows/watch-blood-releases.yml`):** Polls `anomalyco/blood` every 6 hours for new upstream releases, bumps `toolchain.ts`, `fly.toml`, and all 30 `package.blood` toolchain pins, runs `bench:verify`, pushes a release branch + opens a tracking issue with a 1-click PR link, and deploys to Fly.io via SHA-pinned `setup-flyctl` when `FLY_API_TOKEN` is configured.
- **Hosted Blood Repro (`Dockerfile`, `fly.toml`, `deploy/entrypoint.sh`, `deploy/README.md`):** Pre-bakes Blood releases `v0.0.21`–`v0.0.30` inside a Node 22 container, mounts a persistent Fly volume at `/app/.repro-store`, drops privileges to `uid 10001`, and scales to zero when idle (`min_machines_running = 0`).

## Architecture
- `packages/core/` — SHA-256 multi-version toolchain manager (`toolchain.ts`), sync + async BIR VM sandbox (`sandbox.ts`), diagnostic parser & heuristic trap classifier (`taxonomy.ts`).
- `packages/bench/` — 30 dual tasks (`tasks/T01..T30`), Blood+Rust grader (`grader.ts`), model adapters (`adapters.ts`), batched blind grading harness (`grade-blind.ts`), CLI (`cli.ts`), and incremental static leaderboard generator (`site.ts` → `web/bench/index.html`).
- `packages/repro/` — Multi-version matrix & transition detector (`bisect.ts`), ddmin line reducer (`reducer.ts`), GitHub issue formatter & permalink store (`issue.ts`), HTTP workbench server (`server.ts`), CLI (`cli.ts`), and interactive UI (`web/repro/index.html`).
