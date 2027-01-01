# Production container for hosting Blood Repro + scheduled BloodBench runs
# Pre-bakes SHA-256 verified Linux x86_64 Blood releases (v0.0.21..v0.0.29) as non-root.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl tar xz-utils \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 10001 bloodrepro
WORKDIR /app

COPY package.json tsconfig.json README.md ./
COPY packages ./packages
COPY web ./web
COPY docs ./docs

# Pre-warm Blood toolchains + api-diff.txt at build time (override with --build-arg BLOOD_VERSIONS="v0.0.25 v0.0.26 v0.0.27 v0.0.28 v0.0.29")
ARG BLOOD_VERSIONS="v0.0.25 v0.0.26 v0.0.27 v0.0.28 v0.0.29"
RUN mkdir -p /app/.toolchains /app/.repro-store && \
    node -e ' \
      import("./packages/core/toolchain.ts").then(async ({ ensureToolchain }) => { \
        const vers = (process.env.BLOOD_VERSIONS || "").split(/\s+/).filter(Boolean); \
        for (const v of vers) { \
          console.log("Pre-caching Blood", v); \
          await ensureToolchain("/app", v); \
        } \
      }); \
    ' && \
    chown -R bloodrepro:bloodrepro /app

USER bloodrepro
ENV NODE_ENV=production
ENV PORT=4317
ENV HOST=0.0.0.0
ENV BLOOD_REPRO_ALLOW_DOWNLOAD=0

EXPOSE 4317
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD curl -fsS http://127.0.0.1:4317/healthz || exit 1

CMD ["node", "packages/repro/cli.ts", "serve", "--host", "0.0.0.0", "--port", "4317"]
