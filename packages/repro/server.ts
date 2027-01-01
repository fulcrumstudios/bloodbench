import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getSupportedReleases, listCachedToolchains } from "../core/toolchain.ts";
import { runVersionMatrix } from "./bisect.ts";
import { ConcurrencyGate, IpRateLimiter, QueueFullError, VerdictCache } from "./cache.ts";
import { formatGitHubIssueMarkdown, loadPermalink, savePermalink } from "./issue.ts";
import { shrinkRepro } from "./reducer.ts";

const MAX_BODY_BYTES = 64 * 1024;
const FORBIDDEN_HOST_TOKENS = ["std.os.Libc", "std.sys.Process", "extern "];

class HttpError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "Request body too large (max 64 KB)"));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new HttpError(400, "Request body must be a JSON object"));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new HttpError(400, "Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders?: Record<string, string>): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * Resolves the real client IP without trusting user-spoofable X-Forwarded-For headers.
 * On Fly.io, Fly-Client-IP is injected and overwritten at the Fly edge proxy.
 */
function clientIp(req: IncomingMessage): string {
  if (process.env.FLY_APP_NAME) {
    const flyIp = req.headers["fly-client-ip"];
    if (typeof flyIp === "string" && flyIp.trim()) return flyIp.trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

function buildPermalinkUrl(req: IncomingMessage, id: string): string {
  const proto = req.headers["x-forwarded-proto"] === "https" || process.env.FLY_APP_NAME ? "https" : "http";
  const host = req.headers.host ?? "127.0.0.1";
  return `${proto}://${host}/r/${id}`;
}

function validateSnippet(code: string): string | null {
  if (!code.trim()) return "Missing Blood source code";
  if (code.length > 48 * 1024) return "Snippet too large (max 48 KB)";
  for (const tok of FORBIDDEN_HOST_TOKENS) {
    if (code.includes(tok)) {
      return `Disallowed host FFI/process token in hosted VM sandbox: ${tok}`;
    }
  }
  return null;
}

export function createReproServer(rootDir: string): Server {
  const indexHtmlPath = join(rootDir, "web", "repro", "index.html");
  const cache = new VerdictCache(rootDir);
  const ratePerMin = Number(process.env.BLOOD_REPRO_RATE_PER_MIN ?? "30");
  const maxConc = Number(process.env.BLOOD_REPRO_MAX_CONCURRENCY ?? "2");
  const allowDownload = process.env.BLOOD_REPRO_ALLOW_DOWNLOAD !== "0";
  const limiter = new IpRateLimiter(Math.max(4, Math.floor(ratePerMin / 2)), ratePerMin);
  const gate = new ConcurrencyGate(maxConc, 16);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");

      if (req.method === "GET" && url.pathname === "/healthz") {
        sendJson(res, 200, {
          ok: true,
          cachedVersions: listCachedToolchains(rootDir),
          allowDownload,
          queue: gate.stats(),
        });
        return;
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname.startsWith("/r/"))) {
        const html = readFileSync(indexHtmlPath, "utf8");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(html);
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/versions") {
        const cached = listCachedToolchains(rootDir);
        sendJson(res, 200, {
          cached,
          supported: allowDownload ? getSupportedReleases() : cached,
          allowDownload,
        });
        return;
      }

      if (req.method === "GET" && url.pathname.startsWith("/api/repro/")) {
        const id = url.pathname.slice("/api/repro/".length);
        const stored = loadPermalink(rootDir, id);
        if (!stored) {
          sendJson(res, 404, { error: "Repro not found" });
          return;
        }
        const permalink = buildPermalinkUrl(req, stored.id);
        sendJson(res, 200, {
          result: stored,
          permalink,
          issueMarkdown: formatGitHubIssueMarkdown(stored, permalink),
        });
        return;
      }

      if (req.method === "POST" && (url.pathname === "/api/matrix" || url.pathname === "/api/shrink")) {
        const rl = limiter.allow(clientIp(req));
        if (!rl.ok) {
          sendJson(
            res,
            429,
            { error: "Rate limit exceeded. Please retry shortly." },
            { "Retry-After": String(rl.retryAfterSec) },
          );
          return;
        }
      }

      if (req.method === "POST" && url.pathname === "/api/matrix") {
        const body = await readJsonBody(req);
        const code = typeof body.code === "string" ? body.code : "";
        const errMsg = validateSnippet(code);
        if (errMsg) {
          sendJson(res, 400, { error: errMsg });
          return;
        }
        const cached = listCachedToolchains(rootDir);
        let versions = Array.isArray(body.versions) && body.versions.length > 0 ? body.versions.map(String) : cached;
        if (!allowDownload) {
          versions = versions.filter((v) => cached.includes(v.startsWith("v") ? v : `v${v}`));
        }
        if (versions.length === 0) {
          sendJson(res, 400, { error: "No allowed/cached Blood versions selected" });
          return;
        }
        if (versions.length > 12) {
          sendJson(res, 400, { error: "Maximum 12 versions per request" });
          return;
        }
        const mode = body.mode === "check" || body.mode === "test" ? body.mode : undefined;
        const result = await gate.run(() =>
          runVersionMatrix({ rootDir, code, versions, mode, cache, timeoutMs: 25_000, totalDeadlineMs: 120_000 }),
        );
        const id = savePermalink(rootDir, result);
        const permalink = buildPermalinkUrl(req, id);
        sendJson(res, 200, {
          result,
          permalink,
          issueMarkdown: formatGitHubIssueMarkdown(result, permalink),
        });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/shrink") {
        const body = await readJsonBody(req);
        const code = typeof body.code === "string" ? body.code : "";
        const errMsg = validateSnippet(code);
        if (errMsg) {
          sendJson(res, 400, { error: errMsg });
          return;
        }
        const badVersion = typeof body.badVersion === "string" ? body.badVersion : "";
        const goodVersion = typeof body.goodVersion === "string" && body.goodVersion ? body.goodVersion : undefined;
        if (!badVersion) {
          sendJson(res, 400, { error: "badVersion is required" });
          return;
        }
        const cached = listCachedToolchains(rootDir);
        if (!allowDownload && (!cached.includes(badVersion) || (goodVersion && !cached.includes(goodVersion)))) {
          sendJson(res, 400, { error: "Requested version is not pre-cached on this server" });
          return;
        }
        const shrunk = await gate.run(() =>
          shrinkRepro({ rootDir, code, badVersion, goodVersion, maxSteps: 25, totalDeadlineMs: 55_000 }),
        );
        sendJson(res, 200, shrunk);
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      if (err instanceof QueueFullError) {
        sendJson(res, 503, { error: err.message }, { "Retry-After": "5" });
        return;
      }
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });
}
