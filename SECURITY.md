# Security Policy

## Scope
This repository hosts two components:
1. **BloodBench (`packages/bench`):** Offline benchmark suite and static leaderboard (`web/bench/`).
2. **Blood Repro (`packages/repro`):** Multi-version Blood compiler workbench hosted at `https://blood-repro.fly.dev/` that executes untrusted Blood snippets inside Blood's BIR VM (`--engine vm`).

Note that Blood itself (`anomalyco/blood`) is early pre-alpha software; see upstream's [Security Policy](https://github.com/anomalyco/blood/blob/dev/.github/SECURITY.md).

## Reporting a Vulnerability
Please report security issues (sandbox escapes, container hardening bypasses, rate-limit/DoS flaws, or XSS in the web UI) privately rather than opening a public issue:
- **GitHub Security Advisories:** https://github.com/fulcrumstudios/bloodbench/security/advisories/new
- **Email:** security@fulcrumstudios.dev

Include minimal reproduction steps, affected component/version, and expected vs. actual behavior. We aim to acknowledge reports within 48 hours.
