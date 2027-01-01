# Hosting Blood Repro & BloodBench

## 1. BloodBench Static Leaderboard (Cloudflare Pages / GitHub Pages)
`web/bench/index.html` and `web/bench/leaderboard.json` are 100% static — zero server required:
```powershell
npm run bench:site
# Deploy web/bench/ directly to Cloudflare Pages, GitHub Pages, or Netlify
```

## 2. Blood Repro Hosted Runner (Fly.io / Railway / Docker)
Blood Repro executes untrusted Blood snippets strictly inside Blood's **BIR VM (`--engine vm`)** (which refuses host effects like `std.sys.Fs` / sockets / `Libc`), with:
- Unprivileged `bloodrepro` container user (`uid 10001`),
- Content-addressed verdict cache (`.repro-store/verdicts/`),
- Per-IP token-bucket rate limiting (`BLOOD_REPRO_RATE_PER_MIN`),
- Bounded concurrency semaphore (`BLOOD_REPRO_MAX_CONCURRENCY`),
- Static forbidden-API guard (`std.os.Libc`, `extern`, `std.sys.Process`, `std.sys.Fs`),
- `BLOOD_REPRO_ALLOW_DOWNLOAD=0` in production so visitors can only run pre-baked SHA-256-verified releases.

### Deploy to Fly.io
```sh
fly launch --no-deploy
fly deploy
```

### Build & Run Locally via Docker
```sh
docker build -t blood-repro .
docker run --rm -p 4317:4317 --cap-drop=ALL --security-opt=no-new-privileges blood-repro
```
