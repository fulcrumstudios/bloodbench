# BloodBench & Blood Repro

Dual developer & research suite for the [Blood](https://github.com/anomalyco/blood) programming language by [Fulcrum Studios](https://github.com/fulcrumstudios).

Both tools share a zero-dependency Node.js (`>=22.6`) core (`packages/core`) that downloads, SHA-256 verifies, and caches official Blood compiler releases (`v0.0.19`–`v0.0.29+`) alongside their exact pinned `SKILL.md` and `api-diff.txt`, executing code in isolated BIR VM sandboxes with zero Docker and zero native C toolchain required.

---

## 1. BloodBench (`packages/bench`)
Zero-contamination multi-model AI coding benchmark & Blood-vs-Rust parity leaderboard.
- **25 verified dual Blood (`v0.0.29`) + Rust (`cargo test`) tasks:**
  - **Core Suite (`T01–T15`):** ownership/bytes, typed `service`/`needs`/`layer` effects, `std.Tape` property shrinking, structured concurrency (`race` + `Tasks.Deterministic`), typed enum errors, `@derive(std.Json)`, UTF-8 slicing, bounded LRU cache, multi-service retry backoff, recursive `Box<Expr>` ASTs, streaming CSV, SemVer sorting, INI config parsing, interval merging, and RLE/varint codecs.
  - **Hard Suite (`T16–T25`):** `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` zero-alloc scanning & circular ring buffer, `linear struct` mandatory-consumption transactions, `@overflow(wrap)` FNV-1a WAL recovery with 32-seed truncation testing, POSIX cron matcher, POSIX path canonicalization, exact-integer fractional token bucket, template engine with rich error payloads, `@derive(std.Json)` atomic JSON patch rollback, and a multi-file price-time-priority order book matcher.
- **Paired evaluation modes:** `no-skill` vs. `with-skill` (pinned release `SKILL.md`), `Pass@1` (one-shot) vs. `Pass@3` (compiler-feedback self-repair), and automatic compiler-trap classification (`rust_habit`, `ownership_error`, `effect_error`, `syntax_or_type_error`, `ts_js_habit`, `python_habit`).
- **Pluggable model runners:** OpenAI-compatible HTTP APIs, local CLI adapters (`cli-claude`, `cli-codex`, `cli-agy`, `cli-ollama` via `/api/chat`), and blind single-shot prompt exporter/grader (`packages/bench/grade-blind.ts`).

### Initial Sweep Highlights (130 Graded Evaluations · Blood `v0.0.29` vs. Rust)

| Model | Mode | Suite | Pass@1 | Pass@3 | Avg Out Tok | Avg Time | Top Failure Traps |
|---|---|---:|---:|---:|---:|---:|---|
| **GPT-6.3-Astra** | Blood `with-skill` | 15 (Pilot + Hard) | **100%** | **100%** | **458** | **14.5s** | none |
| **GPT-6.3-Astra** | Rust baseline | 15 (Pilot + Hard) | 100% | 100% | 584 | 16.6s | none |
| **Claude Opus 5.6** | Blood `with-skill` | 15 (Pilot + Hard) | **100%** | **100%** | 1,759 | 18.4s | none |
| **Claude Opus 5.6** | Rust baseline | 15 (Pilot + Hard) | 100% | 100% | 1,355 | 12.7s | none |
| **Claude Sonnet 5.6** | Blood `with-skill` | 10 (Hard T16–T25) | **100%** | **100%** | 1,733 | 15.2s | none |
| **Gemini 4 Neon High** | Blood `with-skill` | 10 (Hard, 1-shot) | **100%** | *1-shot* | — | 35.4s | none |
| **Gemini 4 Carbon High** | Blood `with-skill` | 10 (Hard, 1-shot) | **100%** | *1-shot* | — | 82.2s | none |
| **GPT-6.2-Sol** | Blood `with-skill` | 10 (Hard T16–T25) | **90%** | **100%** | 505 | 15.3s | `syntax_or_type_error` (1) |
| **Claude Opus 5.6** | Blood `no-skill` | 5 (Pilot) | **0%** | **60%** | 2,961 | 34.2s | `rust_habit` (7), `ownership_error` (6) |
| **GPT-6.3-Astra** | Blood `no-skill` | 5 (Pilot) | **0%** | **40%** | 1,058 | 34.6s | `rust_habit` (6), `ownership_error` (4) |
| **gemma4:12b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 80% / **0%** | 80% / **0%** | 681 / 5,407 | 5.4s / 45.2s | `syntax_or_type_error` (7), `rust_habit` (6) |
| **qwen3.5:9b** (local) | Rust / Blood `with-skill` | 5 (Pilot) | 40% / **0%** | 80% / **0%** | 2,452 / 1,444 | 33.0s / 22.8s | `rust_habit` (9), `effect_error` (6) |

**Key Takeaway:** With pinned release `SKILL.md`, frontier models reach **100% Pass@1** on hard Blood tasks (`@budget`, `linear struct`, `@overflow(wrap)`, multi-file matching) at **0.78×–1.30×** Rust output tokens (GPT-6.3-Astra uses **22% fewer** output tokens and runs **13% faster** in Blood than Rust). The severe token/failure cliff appears when `SKILL.md` is omitted (`0% Pass@1`) or on 9B–12B open-weights local models that struggle to override Rust pretraining habits.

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
- **Static Leaderboard (`.github/workflows/pages.yml`):** Auto-deploys `web/bench/` (interactive suite filter + per-task heatmap + trap taxonomy) to GitHub Pages on push to `main`.
- **Hosted Blood Repro (`Dockerfile`, `fly.toml`, `deploy/README.md`):** Pre-bakes Blood releases (`v0.0.27`–`v0.0.29`) inside a minimal Node 22 container with IP rate limiting, concurrency gates, verdict caching, and forbidden-API filtering for zero-cold-start Fly.io deployment.

## Architecture
- `packages/core/` — SHA-256 multi-version toolchain manager (`toolchain.ts`), isolated BIR VM sandbox (`sandbox.ts`), diagnostic parser & trap classifier (`taxonomy.ts`).
- `packages/bench/` — 25 dual tasks (`tasks/T01..T25`), Blood+Rust grader (`grader.ts`), model adapters (`adapters.ts`), blind grading harness (`grade-blind.ts`), CLI (`cli.ts`), and static leaderboard generator (`site.ts` → `web/bench/index.html`).
- `packages/repro/` — Multi-version matrix & transition detector (`bisect.ts`), ddmin line reducer (`reducer.ts`), GitHub issue formatter & permalink store (`issue.ts`), HTTP workbench server (`server.ts`), CLI (`cli.ts`), and interactive UI (`web/repro/index.html`).
