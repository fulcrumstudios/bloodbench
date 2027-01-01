# BloodBench & Blood Repro

> **Live BloodBench Leaderboard:** https://fulcrumstudios.github.io/bloodbench/
> **Live Blood Repro Workbench:** https://blood-repro.fly.dev/
> **Methodology & Caveats:** [docs/methodology.md](./docs/methodology.md)

Dual developer & research suite for the [Blood](https://github.com/anomalyco/blood) programming language by [Fulcrum Studios](https://github.com/fulcrumstudios).

Both tools share a zero-dependency Node.js (`>=22.6`) core (`packages/core`) that downloads, SHA-256 verifies, and caches official Blood compiler releases (`v0.0.19`–`v0.0.29+`) alongside their exact pinned `SKILL.md` and `api-diff.txt`, executing code in isolated BIR VM sandboxes with zero Docker and zero native C toolchain required.

---

## 1. BloodBench (`packages/bench`)
Multi-model coding benchmark & Blood-vs-Rust comparison for a post-cutoff language (`Blood v0.0.29`, launched Dec 12, 2026).

**Headline v0.1 finding:** *With the release's pinned `SKILL.md`, frontier models solved 90–100% of evaluated tasks on the first try; without it, two frontier models dropped to 0/5 Pass@1.*

- **25 verified dual Blood (`v0.0.29`) + Rust (`cargo test`) tasks** (**15 evaluated so far:** 5 Pilot tasks `T01, T02, T06, T09, T13` + 10 Hard tasks `T16–T25`; 1 run per task):
  - **Core Suite (`T01–T15`):** ownership/bytes, typed `service`/`needs`/`layer` effects, `std.Tape` property shrinking, structured concurrency (`race` + `Tasks.Deterministic`), typed enum errors, `@derive(std.Json)`, UTF-8 slicing, bounded LRU cache, multi-service retry backoff, recursive `Box<Expr>` ASTs, CSV parsing, SemVer sorting, graph topological sort, interval merging, and circuit breakers.
  - **Hard Suite (`T16–T25`):** `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` zero-alloc byte scanner & circular ring buffer, `linear struct Tx` mandatory consumption, `@overflow(wrap)` FNV-1a WAL recovery with 32-seed truncation testing, POSIX cron matcher, POSIX path canonicalization, exact-integer fractional token bucket, template engine with rich error payloads, `@derive(std.Json)` atomic JSON patch rollback, and a multi-file price-time-priority order book matcher.

### Initial Sweep Results (130 Graded Evaluations · 15/25 Tasks · 1 Run/Task)

#### Primary Protocol — Per-Task Prompts (Up to 3 Turns)
*Token and time columns include vendor CLI harness / reasoning overhead — compare within-model only (Blood vs. Rust).*

| Model | Mode | Tasks | Pass@1 | Pass@3 | Avg Out Tok* | Avg Time* | Top Heuristic Traps |
|---|---|---:|---:|---:|---:|---:|---|
| **GPT-6.3-Astra** | Blood `with-skill` | 15 (5 Pilot + 10 Hard) | **15/15 (100%)** | **15/15 (100%)** | 458 | 14.5s | none |
| **GPT-6.3-Astra** | Rust (stdlib only) | 15 (5 Pilot + 10 Hard) | 15/15 (100%) | 15/15 (100%) | 584 | 16.6s | none |
| **Claude Opus 5.6** | Blood `with-skill` | 15 (5 Pilot + 10 Hard) | **15/15 (100%)** | **15/15 (100%)** | 1,759 | 18.4s | none |
| **Claude Opus 5.6** | Rust (stdlib only) | 15 (5 Pilot + 10 Hard) | 15/15 (100%) | 15/15 (100%) | 1,355 | 12.7s | none |
| **Claude Sonnet 5.6** | Blood `with-skill` | 10 (Hard `T16–T25`) | **10/10 (100%)** | **10/10 (100%)** | 1,733 | 15.2s | none |
| **GPT-6.2-Sol** | Blood `with-skill` | 10 (Hard `T16–T25`) | **9/10 (90%)** | **10/10 (100%)** | 505 | 15.3s | `syntax_or_type_error` (1) |
| **Claude Opus 5.6** | Blood `no-skill` | 5 (Pilot) | **0/5 (0%)** | **3/5 (60%)** | 2,961 | 34.2s | `rust_habit` (7), `ownership_error` (6) |
| **GPT-6.3-Astra** | Blood `no-skill` | 5 (Pilot) | **0/5 (0%)** | **2/5 (40%)** | 1,058 | 34.6s | `rust_habit` (6), `ownership_error` (4) |
| **gemma4:12b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 4/5 / **0/5** | 4/5 / **0/5** | 681 / 5,407 | 5.4s / 45.2s | `syntax_or_type_error` (7), `rust_habit` (6) |
| **qwen3.5:9b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 2/5 / **0/5** | 4/5 / **0/5** | 2,452 / 1,444 | 33.0s / 22.8s | `rust_habit` (9), `effect_error` (6) |

#### Separate Protocol — Batched Single-Shot Blind (10 Tasks in One Prompt)
*Evaluated via `packages/bench/grade-blind.ts` with no compiler feedback; per-task latency and tokens are intentionally omitted.*

| Model | Mode | Tasks | Pass@1 (1-shot) |
|---|---|---:|---:|
| **Gemini 4 Neon High** | Blood `with-skill` | 10 (Hard `T16–T25`) | **10/10 (100%)** |
| **Gemini 4 Carbon High** | Blood `with-skill` | 10 (Hard `T16–T25`) | **10/10 (100%)** |

#### Blood vs. Rust Output Token Parity (Within-Model Breakdown)
Because `T06` and `T23` leverage Blood's built-in `@derive(std.Json)` whereas the stdlib-only Rust baselines hand-write JSON parsing (no `serde_json`), we report both totals and non-JSON (`n=13`) per-task medians:
- **GPT-6.3-Astra:** `0.79×` pooled across all 15 tasks; **`1.08×` median per-task** (`0.91×` pooled, `0.96×` wall time) across the **13 non-JSON tasks**.
- **Claude Opus 5.6:** `1.30×` pooled across all 15 tasks; **`1.91×` median per-task** (`1.52×` pooled, `1.60×` wall time) across the **13 non-JSON tasks**.
- **Takeaway:** With pinned `SKILL.md`, frontier Blood output stays near ~1.1×–1.9× Rust (not 6×) and achieves near-total Pass@1 saturation on single/two-file tasks. The steep token and failure cliff appears when `SKILL.md` is omitted (`0/5` Pass@1) or on 9B–12B local models. See [docs/methodology.md](./docs/methodology.md) for full caveats.

```powershell
# Verify all 25 reference solutions (Blood v0.0.29 + Rust) and confirm starter stubs fail
npm run bench:verify

# List all 25 benchmark tasks
npm run bench -- list-tasks

# Run a model across Blood + Rust and rebuild the interactive leaderboard (web/bench/index.html)
npm run bench -- run --model cli-claude:claude-opus-5-6 --lang both --condition with-skill --max-turns 3
npm run bench:site
```

---

## 2. Blood Repro (`packages/repro`)
*"One link. Every Blood version."* — Multi-version compiler matrix, regression bisector, `api-diff.txt` cross-checker, delta-debugging shrinker, and 1-click GitHub issue formatter.

- **Hosted Workbench:** https://blood-repro.fly.dev/ (pre-baked with Blood `v0.0.21`–`v0.0.29`, persistent Fly volume for permalinks, async non-blocking BIR VM execution, scale-to-zero auto-stop).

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

## CI, Leaderboard Hosting & Deployment
- **CI (`.github/workflows/ci.yml`):** Verifies Core + Repro tests (`npm test`) and all 25 Blood + Rust reference tasks (`npm run bench:verify`) on every PR and push to `main`.
- **Static Leaderboard (`.github/workflows/pages.yml`):** Auto-deploys `web/bench/` to GitHub Pages on push to `main`.
- **Hosted Blood Repro (`Dockerfile`, `fly.toml`, `deploy/entrypoint.sh`, `deploy/README.md`):** Pre-bakes Blood releases `v0.0.21`–`v0.0.29` inside a Node 22 container, mounts a persistent Fly volume at `/app/.repro-store`, drops privileges to `uid 10001`, and scales to zero when idle (`min_machines_running = 0`).

## Architecture
- `packages/core/` — SHA-256 multi-version toolchain manager (`toolchain.ts`), sync + async BIR VM sandbox (`sandbox.ts`), diagnostic parser & heuristic trap classifier (`taxonomy.ts`).
- `packages/bench/` — 25 dual tasks (`tasks/T01..T25`), Blood+Rust grader (`grader.ts`), model adapters (`adapters.ts`), batched blind grading harness (`grade-blind.ts`), CLI (`cli.ts`), and static leaderboard generator (`site.ts` → `web/bench/index.html`).
- `packages/repro/` — Multi-version matrix & transition detector (`bisect.ts`), ddmin line reducer (`reducer.ts`), GitHub issue formatter & permalink store (`issue.ts`), HTTP workbench server (`server.ts`), CLI (`cli.ts`), and interactive UI (`web/repro/index.html`).
