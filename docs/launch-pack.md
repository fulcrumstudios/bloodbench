# BloodBench & Blood Repro — Launch Pack

> **Live BloodBench Leaderboard:** https://fulcrumstudios.github.io/bloodbench/
> **Live Blood Repro Workbench:** https://blood-repro.fly.dev/
> **GitHub Repository:** https://github.com/fulcrumstudios/bloodbench
> **Methodology & Caveats:** [docs/methodology.md](./methodology.md)

---

## 1. Show HN Post

**Title:**
> Show HN: Blood Repro & BloodBench – Multi-version compiler workbench and AI coding benchmark for Blood

**First Comment (Author Context):**
> Hi HN — I built two companion open-source tools for **Blood** (`anomalyco/blood`, the new systems language launched Dec 12, 2026) that share a single zero-dependency Node core (`packages/core`) running official SHA-256-verified Blood compiler releases inside Blood's BIR VM (`--engine vm`, zero Docker / zero C toolchain needed locally):
>
> **1. Blood Repro (https://blood-repro.fly.dev/)**
> Blood has shipped 10 releases in ~9 days (`v0.0.21` through `v0.0.30`), and upstream `needs-repro` / `needs-retest` issues auto-close after 7 days. Blood Repro lets you paste a snippet, run `blood check` / `blood test` across all 10 pre-baked releases at once, bisect the exact version boundary (`regression`, `fixed`, `non-monotonic`, or `inconclusive` on timeout), automatically cross-check matching lines in the release's official `api-diff.txt`, delta-shrink (`ddmin`) failing code, and copy a formatted GitHub issue with a persisted permalink.
> - Example live regression (`v0.0.28 -> v0.0.29` `std.os.from_raw` effect change, still failing on `v0.0.30`): https://blood-repro.fly.dev/r/075ac7cd5a
> - Hardened for public traffic: BIR VM refuses host effects (`std.sys.Fs`, sockets, env), unprivileged container (`uid 10001`), async non-blocking sandbox with process-group kill & 60s request deadline, persistent Fly volume for permalinks, and `Fly-Client-IP` rate limiting.
>
> **2. BloodBench (https://fulcrumstudios.github.io/bloodbench/)**
> Since Blood postdates current LLM training cutoffs, it is a clean testbed for how well models learn a new systems language from in-context docs (`SKILL.md`) vs. zero-shot compiler feedback, paired against Rust baselines (v0.2 benchmark pinned to `Blood v0.0.29`).
> - **Headline v0.2 finding:** Across 30 matched frontier evaluations (15 tasks × Opus 5.6 & GPT-6.3-Astra), release-pinned `SKILL.md` lifted one-shot `Pass@1` from **3/30 (10.0%)** to **30/30 (100%)** (and `Pass@3` from **12/30 (40.0%)** to **30/30**), while local 9B–12B models (`gemma4:12b`, `qwen3.5:9b`) scored **4/5 (80%) Pass@3 in Rust** vs **0/5 (0%) in Blood** (`n=5` Pilot tasks per model) even with `SKILL.md`. Across all 30 tasks (`T01–T30`), both Opus 5.6 and GPT-6.3-Astra hit **28/30 (93.3%) Pass@1** and **30/30 Pass@3** with `SKILL.md`.
> - **Honest caveats (documented in `docs/methodology.md`):** On `T06` & `T23`, Blood uses built-in `@derive(std.Json)` while our stdlib-only Rust baselines hand-write JSON parsing; across the **28 non-JSON tasks**, median per-task Blood ÷ Rust output tokens are **1.10×** on GPT-6.3-Astra and **1.67×** on Claude Opus 5.6 (far below the 6× claims floating around, though Blood is not shorter once JSON is controlled for). CLI token/time metrics include harness overhead and should be compared within-model only.
>
> Repo (MIT): https://github.com/fulcrumstudios/bloodbench — feedback, harder multi-file task PRs, and methodology critiques are very welcome!

---

## 2. X / Twitter Launch Thread

**Tweet 1:**
> Built two open-source tools for @anomalyco's new **Blood** programming language:
>
> 1. **Blood Repro** — paste code, test across 10 Blood releases (`v0.0.21–v0.0.30`), cross-check `api-diff.txt`, auto-shrink failures, and share a permalink: https://blood-repro.fly.dev/
> 2. **BloodBench** — post-cutoff AI coding benchmark (`v0.0.29`) comparing Blood vs. Rust: https://fulcrumstudios.github.io/bloodbench/
>
> Short thread on what surprised us 🧵👇

**Tweet 2:**
> Why Blood Repro? Blood shipped 10 releases in ~9 days (`v0.0.21–v0.0.30`) and `needs-repro` / `needs-retest` issues auto-close after 7 days.
>
> Paste a snippet once → see exact `v0.0.21..v0.0.30` pass/fail strip, matched `api-diff.txt` lines, delta-shrunk minimal repro, and 1-click GitHub issue markdown.
>
> Live example (`v0.0.28 → v0.0.29` breaking `std.os.from_raw` change): https://blood-repro.fly.dev/r/075ac7cd5a

**Tweet 3:**
> On BloodBench, the biggest surprise wasn't frontier model overhead — it was the **SKILL.md cliff** and the **local-model cliff**:
>
> - Frontier models + pinned `SKILL.md`: **28/30 (93.3%) Pass@1, 30/30 Pass@3** across Core, Hard (`@budget`, `linear struct`, `@overflow(wrap)`), and Frontier (multi-service saga, Raft replication, zero-alloc VM, incremental DAG) suites.
> - Drop `SKILL.md`: Opus 5.6 & GPT-6.3-Astra fell to **3/30 (10%) Pass@1** and **12/30 (40%) Pass@3** (dominated by `rust_habit` and `ownership_error`).
> - Local 9B–12B models (`gemma4:12b`, `qwen3.5:9b`, `n=5` Pilot tasks each): **4/5 (80%) Rust → 0/5 Blood** even *with* `SKILL.md`.

**Tweet 4:**
> What about the "Blood burns 6× more tokens than Rust" claim?
>
> Controlled carefully (across the **28 non-JSON tasks** where Rust doesn't have to hand-roll JSON vs Blood's `@derive(std.Json)`):
> - GPT-6.3-Astra: **1.10×** median per-task output tokens vs Rust
> - Claude Opus 5.6: **1.67×** median per-task output tokens vs Rust
>
> Full methodology, caveats, and MIT source: https://github.com/fulcrumstudios/bloodbench

---

## 3. Blood Discord Announcement

> Hey everyone — we shipped two open-source tools for Blood:
>
> - **Blood Repro** (https://blood-repro.fly.dev/): Paste a snippet, run `blood check` / `blood test` across 10 pre-baked Blood releases (`v0.0.21–v0.0.30`) inside `--engine vm`, auto-match `api-diff.txt` at the breaking release boundary, delta-shrink failing snippets, and copy GitHub issue markdown with a persisted permalink.
> - **BloodBench** (https://fulcrumstudios.github.io/bloodbench/): 30 verified dual Blood (`v0.0.29`) + Rust coding tasks (including `@budget(max_heap_allocs: 0)`, `linear struct`, multi-service sagas, Raft replication, zero-alloc VM, and incremental DAG memoization) measuring release-pinned `SKILL.md` lift, compiler-feedback repair, and heuristic failure traps.
>
> Repo (MIT): https://github.com/fulcrumstudios/bloodbench — would love bug reports, task ideas, or compiler repro edge cases to test!

---

## 4. Verified Retest Comments for Open `anomalyco/blood` `needs-retest` Issues
*(Review before posting manually on GitHub — never bulk-post.)*

### For `anomalyco/blood#13174` (`[compiler] Indexed Vec store causes false view_escapes`)
> Retested on `v0.0.30` (`blood 0.0.30 (#b47e811c)`): this still reproduces (`view_escapes` on `main.blood:25:45`), failing across `v0.0.27`, `v0.0.28`, `v0.0.29`, and `v0.0.30`.
>
> Multi-version repro matrix: https://blood-repro.fly.dev/r/1a1708d908

### For `anomalyco/blood#13175` (`[compiler] Capturing view Mutex<u64> in a fallible Mutex.with block fails block_expand`)
> Retested on `v0.0.30` (`blood 0.0.30 (#b47e811c)`): still reproduces on `bad_view_param` and `bad_struct_view` (`block_expand`), failing across `v0.0.27`, `v0.0.28`, `v0.0.29`, and `v0.0.30`.
>
> Multi-version repro matrix: https://blood-repro.fly.dev/r/fe6e5cb38d
