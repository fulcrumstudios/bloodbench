import { createHash } from "node:crypto";
import { compareSemver, ensureToolchain, matchApiDiffLines } from "../core/toolchain.ts";
import { runInBloodSandbox } from "../core/sandbox.ts";
import type { ReproMatrixResult, SandboxResult } from "../core/types.ts";
import { VerdictCache } from "./cache.ts";

export interface MatrixOptions {
  rootDir: string;
  code: string;
  versions: string[];
  mode?: "check" | "test";
  packageName?: string;
  timeoutMs?: number;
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

  const results: SandboxResult[] = [];
  const apiDiffByVer = new Map<string, string | undefined>();

  for (const ver of sorted) {
    const tc = await ensureToolchain(opts.rootDir, ver);
    apiDiffByVer.set(ver, tc.apiDiffPath);
    const cached = opts.cache?.get(ver, mode, opts.code);
    if (cached) {
      results.push(cached);
      continue;
    }
    const res = runInBloodSandbox({
      toolchain: tc,
      files,
      mode,
      engine: "vm",
      timeoutMs: opts.timeoutMs ?? 45_000,
    });
    opts.cache?.set(ver, mode, opts.code, res);
    results.push(res);
  }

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
    kind: "flaky",
    firstPassing: passes[0].version,
    firstFailing: fails[0].version,
    apiDiffMatches: [],
  };
}
