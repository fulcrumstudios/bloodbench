import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { extractDiagnosticsFromOutput } from "./taxonomy.ts";
import type { ToolchainHandle } from "./toolchain.ts";
import type { SandboxResult } from "./types.ts";

export interface SandboxRunOptions {
  toolchain: ToolchainHandle;
  /** Either copy a template directory OR write inline files */
  templateDir?: string;
  files?: Record<string, string>;
  mode: "check" | "test";
  engine?: "vm" | "native";
  seeds?: string;
  runLint?: boolean;
  timeoutMs?: number;
}

/**
 * Runs Blood check (+ optional lint & test) inside a completely isolated temp directory
 * with BLOOD_CACHE_DIR strictly outside the checkout (required by Blood v0.0.23+).
 */
export function runInBloodSandbox(opts: SandboxRunOptions): SandboxResult {
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const engine = opts.engine ?? "vm";
  const sandboxDir = mkdtempSync(join(tmpdir(), `blood-sbx-${opts.toolchain.version}-`));
  const workDir = join(sandboxDir, "pkg");
  const cacheDir = join(sandboxDir, "cache");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(cacheDir, { recursive: true });

  try {
    if (opts.templateDir) {
      cpSync(opts.templateDir, workDir, { recursive: true });
    }
    if (opts.files) {
      for (const [relPath, content] of Object.entries(opts.files)) {
        const abs = resolve(workDir, relPath);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, content, "utf8");
      }
    }

    const env = {
      ...process.env,
      BLOOD_CACHE_DIR: cacheDir,
      NO_COLOR: "1",
    };

    // 1. blood --json check
    const check = spawnSync(opts.toolchain.bloodBin, ["--json", "check"], {
      cwd: workDir,
      env,
      encoding: "utf8",
      timeout: timeoutMs,
    });

    if (check.error && (check.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
      return makeTimeout(opts.toolchain, start, check.stdout ?? "", check.stderr ?? "");
    }

    if (check.status !== 0) {
      const diags = extractDiagnosticsFromOutput(check.stdout ?? "", check.stderr ?? "");
      return {
        version: opts.toolchain.version,
        compilerBanner: opts.toolchain.banner,
        ok: false,
        stage: "check",
        checkOk: false,
        lintWarnings: 0,
        testsPassed: 0,
        testsFailed: 0,
        testsRefused: 0,
        replayTokens: [],
        durationMs: Date.now() - start,
        diagnostics: diags,
        rawStdout: check.stdout ?? "",
        rawStderr: check.stderr ?? "",
      };
    }

    // 2. Optional blood --json lint
    let lintWarnings = 0;
    if (opts.runLint) {
      const lint = spawnSync(opts.toolchain.bloodBin, ["--json", "lint"], {
        cwd: workDir,
        env,
        encoding: "utf8",
        timeout: timeoutMs,
      });
      lintWarnings = extractDiagnosticsFromOutput(lint.stdout ?? "", lint.stderr ?? "").length;
    }

    if (opts.mode === "check") {
      return {
        version: opts.toolchain.version,
        compilerBanner: opts.toolchain.banner,
        ok: true,
        stage: "passed",
        checkOk: true,
        lintWarnings,
        testsPassed: 0,
        testsFailed: 0,
        testsRefused: 0,
        replayTokens: [],
        durationMs: Date.now() - start,
        diagnostics: [],
        rawStdout: check.stdout ?? "",
        rawStderr: check.stderr ?? "",
      };
    }

    // 3a. blood --json test (all tests)
    const baseTest = spawnSync(opts.toolchain.bloodBin, ["--json", "test", "--engine", engine], {
      cwd: workDir,
      env,
      encoding: "utf8",
      timeout: timeoutMs,
    });

    if (baseTest.error && (baseTest.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
      return makeTimeout(opts.toolchain, start, baseTest.stdout ?? "", baseTest.stderr ?? "");
    }

    const baseCounts = parseBloodTestJson(baseTest.stdout ?? "", baseTest.stderr ?? "");
    const baseOk =
      baseTest.status === 0 &&
      baseCounts.passedCount > 0 &&
      baseCounts.failedCount === 0 &&
      baseCounts.refusedCount === 0;

    if (!baseOk) {
      const diags = extractDiagnosticsFromOutput(baseTest.stdout ?? "", baseTest.stderr ?? "");
      return {
        version: opts.toolchain.version,
        compilerBanner: opts.toolchain.banner,
        ok: false,
        stage: "test",
        checkOk: true,
        lintWarnings,
        testsPassed: baseCounts.passedCount,
        testsFailed: baseCounts.failedCount || (baseCounts.refusedCount ? 0 : 1),
        testsRefused: baseCounts.refusedCount,
        replayTokens: baseCounts.replayTokens,
        durationMs: Date.now() - start,
        diagnostics: diags,
        rawStdout: baseTest.stdout ?? "",
        rawStderr: baseTest.stderr ?? "",
      };
    }

    let totalPassed = baseCounts.passedCount;
    let combinedOut = baseTest.stdout ?? "";
    let combinedErr = baseTest.stderr ?? "";
    const replayTokens = [...baseCounts.replayTokens];

    // 3b. Optional multi-seed sweep
    if (opts.seeds) {
      const seedTest = spawnSync(
        opts.toolchain.bloodBin,
        ["--json", "test", "--engine", engine, "--seeds", opts.seeds],
        { cwd: workDir, env, encoding: "utf8", timeout: timeoutMs },
      );

      if (seedTest.error && (seedTest.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
        return makeTimeout(opts.toolchain, start, seedTest.stdout ?? "", seedTest.stderr ?? "");
      }

      const seedCounts = parseBloodTestJson(seedTest.stdout ?? "", seedTest.stderr ?? "");
      replayTokens.push(...seedCounts.replayTokens);
      const seedOk =
        seedTest.status === 0 &&
        seedCounts.passedCount > 0 &&
        seedCounts.failedCount === 0 &&
        seedCounts.refusedCount === 0;

      if (!seedOk) {
        const diags = extractDiagnosticsFromOutput(seedTest.stdout ?? "", seedTest.stderr ?? "");
        return {
          version: opts.toolchain.version,
          compilerBanner: opts.toolchain.banner,
          ok: false,
          stage: "test",
          checkOk: true,
          lintWarnings,
          testsPassed: totalPassed,
          testsFailed: seedCounts.failedCount || 1,
          testsRefused: seedCounts.refusedCount,
          replayTokens: [...new Set(replayTokens)],
          durationMs: Date.now() - start,
          diagnostics: diags,
          rawStdout: seedTest.stdout ?? "",
          rawStderr: seedTest.stderr ?? "",
        };
      }
      totalPassed += seedCounts.passedCount;
      combinedOut += `\n${seedTest.stdout ?? ""}`;
      combinedErr += `\n${seedTest.stderr ?? ""}`;
    }

    return {
      version: opts.toolchain.version,
      compilerBanner: opts.toolchain.banner,
      ok: true,
      stage: "passed",
      checkOk: true,
      lintWarnings,
      testsPassed: totalPassed,
      testsFailed: 0,
      testsRefused: 0,
      replayTokens: [...new Set(replayTokens)],
      durationMs: Date.now() - start,
      diagnostics: [],
      rawStdout: combinedOut,
      rawStderr: combinedErr,
    };
  } finally {
    rmSync(sandboxDir, { recursive: true, force: true });
  }
}

export function parseBloodTestJson(
  stdout: string,
  stderr: string,
): { passedCount: number; failedCount: number; refusedCount: number; replayTokens: string[] } {
  const combined = `${stdout}\n${stderr}`;
  const tokens = new Set<string>();
  for (const m of combined.matchAll(/\bbt1_[A-Za-z0-9_-]+\b/g)) {
    tokens.add(m[0]);
  }

  for (const line of combined.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (typeof obj.passed === "number" || typeof obj.failed === "number") {
        return {
          passedCount: Number(obj.passed ?? 0),
          failedCount: Number(obj.failed ?? 0),
          refusedCount: Number(obj.refused ?? 0),
          replayTokens: [...tokens],
        };
      }
      if (obj.summary && typeof obj.summary === "object") {
        const s = obj.summary as Record<string, unknown>;
        return {
          passedCount: Number(s.passed ?? 0),
          failedCount: Number(s.failed ?? 0),
          refusedCount: Number(s.refused ?? 0),
          replayTokens: [...tokens],
        };
      }
    } catch {
      // ignore
    }
  }

  const mp = combined.match(/(\d+)\s+passed/i);
  const mf = combined.match(/(\d+)\s+failed/i);
  return {
    passedCount: mp ? Number(mp[1]) : 0,
    failedCount: mf ? Number(mf[1]) : 0,
    refusedCount: 0,
    replayTokens: [...tokens],
  };
}

function makeTimeout(tc: ToolchainHandle, start: number, stdout: string, stderr: string): SandboxResult {
  return {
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
    durationMs: Date.now() - start,
    diagnostics: [{ severity: "error", message: "Sandbox execution timed out" }],
    rawStdout: stdout,
    rawStderr: stderr,
  };
}
