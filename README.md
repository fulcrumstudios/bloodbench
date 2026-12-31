# BloodBench & Blood Repro

A dual-tool suite for the [Blood](https://github.com/anomalyco/blood) programming language built by [Fulcrum Studios](https://fulcrumstudios.dev):

1. **BloodBench** (packages/bench): Zero-contamination multi-model AI coding benchmark & Blood-vs-Rust parity leaderboard graded with Blood's own BIR VM, typed effects (
eeds/provide), structured concurrency, and std.Tape property shrinking.
2. **Blood Repro** (packages/repro): Multi-version compiler matrix, regression bisector, pi-diff.txt cross-checker, delta-reducer, and GitHub issue repro workbench.

Both tools share the same SHA-256-verified multi-version Blood toolchain & isolated sandbox core (packages/core).
