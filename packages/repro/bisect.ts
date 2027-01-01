import { createHash } from "node:crypto";
import { compareSemver, ensureToolchain, matchApiDiffLines } from "../core/toolchain.ts";
import { runInBloodSandboxAsync } from "../core/sandbox.ts";
import type { ReproMatrixResult, SandboxResult } from "../core/types.ts";
import { VerdictCache } from "./cache.ts";

export interface MatrixOptions {
  rootDir: string;
  code: string;
  versions: string[];
  mode?: "check" | "test";
  packageName?: string;
  timeoutMs?: number;
  totalDeadlineMs?: number;
  cache?: VerdictCache;
}

export function normalizeSnippetToPackage(code: string, fallbackPkg = "repro"): { packageName: string; files: Record<string, string> } {
  const nsMatch = code.match(/^\s*namespace\s+([a-zA-Z_][a-zA-Z0-9_]*)/m);
  const packageName = nsMatch ? nsMatch[1] : fallbackPkg;
  const body = nsMatch ? code : `namespace ${packageName}\n\n${code}`;
  const pkgManifest = `Package {\n    name: "${packageName}"\n    version: "0.1.0"\n}\n`;
  return {
    packageName,
    files: {
      "package.blood": pkgManifest,
      "main.blood": body.endsWith("\n") ? body : body + "\n",
    },
  };
}

export async function runVersionMatrix(opts: MatrixOptions): Promise<ReproMatrixResult> {
  const mode = opts.mode ?? (/\btest\s+"/.test(opts.code) ? "test" : "check");
  const sorted = [...new Set(opts.versions.map((v) => (v.startsWith("v") ? v : `v${v}`)))].sort(compareSemver);
  const { packageName, files } = normalizeSnippetToPackage(opts.code, opts.packageName ?? "repro");

  const resultsByVer = new Map<string, SandboxResult>();
  const apiDiffByVer = new Map<string, string | undefined>();
  const startedAt = Date.now();
  const totalDeadlineMs = opts.totalDeadlineMs ?? 120_000;
  const perVersionTimeout = opts.timeoutMs ?? 25_000;

  // Execute newest releases first with bounded concurrency (2) so 10-version runs finish quickly
  const queue = [...sorted].reverse();
  const runOne = async (ver: string) => {
    const tc = await ensureToolchain(opts.rootDir, ver);
    apiDiffByVer.set(ver, tc.apiDiffPath);
    const cached = opts.cache?.get(ver, mode, opts.code);
    if (cached && cached.stage !== "timeout") {
      resultsByVer.set(ver, cached);
      return;
    }
    const leftMs = totalDeadlineMs - (Date.now() - startedAt);
    if (leftMs <= 500) {
      resultsByVer.set(ver, {
        version: tc.version,
        compilerBanner: tc.banner,
        ok: false,
        stage: "timeout",
        checkOk: false,
        lintWarnings: 0,
        testsPassed: 0,
        testsFailed: 1,
        testsRefused: 0,
        replayTokens: [],
        durationMs: 0,
        diagnostics: [{ severity: "error", message: `Matrix request deadline exceeded (${Math.round(totalDeadlineMs / 1000)}s total budget)` }],
        rawStdout: "",
        rawStderr: "",
      });
      return;
    }
    const res = await runInBloodSandboxAsync({
      toolchain: tc,
      files,
      mode,
      engine: "vm",
      timeoutMs: Math.min(perVersionTimeout, leftMs),
    });
    if (res.stage !== "timeout") {
      opts.cache?.set(ver, mode, opts.code, res);
    }
    resultsByVer.set(ver, res);
  };

  const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
    while (queue.length > 0) {
      const ver = queue.shift();
      if (ver) await runOne(ver);
    }
  });
  await Promise.all(workers);

  const results = sorted.map((v) => resultsByVer.get(v)!);

  const transition = analyzeTransition(results, opts.code, apiDiffByVer);
  const id = createHash("sha256")
    .update(JSON.stringify({ code: opts.code, mode, versions: sorted }))
    .digest("hex")
    .slice(0, 10);

  return {
    id,
    createdAt: new Date().toISOString(),
    code: opts.code,
    packageName,
    mode,
    versions: results,
    transition,
  };
}

export function analyzeTransition(
  results: SandboxResult[],
  code: string,
  apiDiffByVer: Map<string, string | undefined>,
): ReproMatrixResult["transition"] {
  if (results.length === 0) {
    return { kind: "all-fail", apiDiffMatches: [] };
  }

  // Never classify timeouts as compiler failures or regressions
  const timedOut = results.filter((r) => r.stage === "timeout");
  if (timedOut.length > 0) {
    const completed = results.filter((r) => r.stage !== "timeout");
    const passes = completed.filter((r) => r.ok);
    const fails = completed.filter((r) => !r.ok);
    return {
      kind: "inconclusive",
      firstPassing: passes[0]?.version,
      firstFailing: fails[0]?.version,
      apiDiffMatches: [],
    };
  }

  const passes = results.filter((r) => r.ok);
  const fails = results.filter((r) => !r.ok);

  if (fails.length === 0) {
    return { kind: "all-pass", firstPassing: results[0].version, apiDiffMatches: [] };
  }
  if (passes.length === 0) {
    const latest = results[results.length - 1];
    const diagText = latest.diagnostics.map((d) => `${d.code ?? ""} ${d.message}`).join("\n");
    return {
      kind: "all-fail",
      firstFailing: results[0].version,
      apiDiffMatches: matchApiDiffLines(apiDiffByVer.get(latest.version), code, diagText),
    };
  }

  // Detect monotonic transitions: pass -> fail (regression) or fail -> pass (fixed)
  let transitions = 0;
  let boundaryIdx = -1;
  for (let i = 1; i < results.length; i++) {
    if (results[i].ok !== results[i - 1].ok) {
      transitions++;
      boundaryIdx = i;
    }
  }

  if (transitions === 1 && boundaryIdx > 0) {
    const prev = results[boundaryIdx - 1];
    const cur = results[boundaryIdx];
    const diagText = (cur.ok ? prev : cur).diagnostics.map((d) => `${d.code ?? ""} ${d.message}`).join("\n");
    const apiDiffMatches = matchApiDiffLines(apiDiffByVer.get(cur.version), code, diagText);

    if (prev.ok && !cur.ok) {
      return {
        kind: "regression",
        firstPassing: passes[0].version,
        lastPassingBeforeFail: prev.version,
        firstFailing: cur.version,
        boundaryVersion: cur.version,
        apiDiffMatches,
      };
    }
    return {
      kind: "fixed",
      firstFailing: fails[0].version,
      firstPassing: cur.version,
      boundaryVersion: cur.version,
      apiDiffMatches,
    };
  }

  return {
    kind: "non-monotonic",
    firstPassing: passes[0].version,
    firstFailing: fails[0].version,
    apiDiffMatches: [],
  };
}
