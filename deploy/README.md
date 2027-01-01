# Hosting Blood Repro & BloodBench

## 1. BloodBench Static Leaderboard (GitHub Pages)
`web/bench/index.html` and `web/bench/leaderboard.json` are 100% static and auto-deployed on pushes to `main` via `.github/workflows/pages.yml`:
- Live URL: https://fulcrumstudios.github.io/bloodbench/

```powershell
npm run bench:site
```

## 2. Blood Repro Hosted Runner (Fly.io / Docker)
Live URL: https://blood-repro.fly.dev/

Blood Repro executes untrusted Blood snippets strictly inside Blood's **BIR VM (`--engine vm`)** (which refuses host effects such as `std.sys.Fs`, sockets, and environment reads at runtime), hardened with:
- Unprivileged `bloodrepro` user (`uid 10001`, dropped via `setpriv` after volume ownership setup),
- Async non-blocking subprocess execution with process-group kills on timeout, 512 KB output caps, minimal environment variables, and a 60s total request deadline,
- Persistent Fly volume mounted at `/app/.repro-store` so shared permalinks and verdict cache survive machine auto-stop/restarts,
- Per-IP token-bucket rate limiting keyed on Fly's edge-injected `Fly-Client-IP` header (with stale-bucket eviction),
- Bounded concurrency semaphore (`BLOOD_REPRO_MAX_CONCURRENCY`, HTTP `503` when full),
- Static pre-check blocking `std.os.Libc`, `std.sys.Process`, and `extern `,
- `BLOOD_REPRO_ALLOW_DOWNLOAD=0` in production so visitors can only run pre-baked SHA-256-verified releases (`v0.0.21`–`v0.0.29`), with scale-to-zero `auto_stop_machines = "stop"`.

### Deploy to Fly.io
```sh
fly apps create blood-repro
fly volumes create repro_store --region sjc --size 1 --app blood-repro
fly deploy --remote-only --ha=false
```

### Build & Run Locally via Docker
```sh
docker build -t blood-repro .
docker run --rm -p 4317:4317 -v blood-repro-store:/app/.repro-store blood-repro
```
