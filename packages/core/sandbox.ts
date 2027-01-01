import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { extractDiagnosticsFromOutput } from "./taxonomy.ts";
import type { ToolchainHandle } from "./toolchain.ts";
import type { SandboxResult } from "./types.ts";

const MAX_OUTPUT_BYTES = 512 * 1024;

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

function makeSandboxEnv(cacheDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    BLOOD_CACHE_DIR: cacheDir,
    NO_COLOR: "1",
    TERM: "dumb",
  };
  for (const key of ["PATH", "Path", "HOME", "USERPROFILE", "TEMP", "TMP", "TMPDIR", "SystemRoot", "COMSPEC"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

function prepareSandbox(opts: SandboxRunOptions): { sandboxDir: string; workDir: string; cacheDir: string } {
  const sandboxDir = mkdtempSync(join(tmpdir(), `blood-sbx-${opts.toolchain.version}-`));
  const workDir = join(sandboxDir, "pkg");
  const cacheDir = join(sandboxDir, "cache");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(cacheDir, { recursive: true });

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
  return { sandboxDir, workDir, cacheDir };
}

interface ExecOutcome {
  status: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function spawnAsyncCapped(
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<ExecOutcome> {
  return new Promise((resolvePromise) => {
    const useGroup = process.platform !== "win32";
    const child = spawn(bin, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: useGroup,
    });

    let outBytes = 0;
    let errBytes = 0;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let timedOut = false;
    let settled = false;

    const killTree = () => {
      try {
        if (useGroup && child.pid) {
          process.kill(-child.pid, "SIGKILL");
        } else {
          child.kill("SIGKILL");
        }
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, Math.max(500, timeoutMs));

    child.stdout?.on("data", (chunk: Buffer) => {
      if (outBytes < MAX_OUTPUT_BYTES) {
        const take = chunk.subarray(0, MAX_OUTPUT_BYTES - outBytes);
        outChunks.push(take);
        outBytes += take.length;
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      if (errBytes < MAX_OUTPUT_BYTES) {
        const take = chunk.subarray(0, MAX_OUTPUT_BYTES - errBytes);
        errChunks.push(take);
        errBytes += take.length;
      }
    });

    const finish = (status: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({
        status,
        stdout: Buffer.concat(outChunks).toString("utf8"),
        stderr: Buffer.concat(errChunks).toString("utf8"),
        timedOut,
      });
    };

    child.on("error", () => finish(1));
    child.on("close", (code) => finish(code));
  });
}

/**
 * Non-blocking async Blood sandbox runner for HTTP servers (never freezes Node's event loop).
 * Kills the entire process group on timeout and caps stdout/stderr to prevent memory exhaustion.
 */
export async function runInBloodSandboxAsync(opts: SandboxRunOptions): Promise<SandboxResult> {
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 25_000;
  const engine = opts.engine ?? "vm";
  const { sandboxDir, workDir, cacheDir } = prepareSandbox(opts);
  const env = makeSandboxEnv(cacheDir);
  const remaining = () => Math.max(500, timeoutMs - (Date.now() - start));

  try {
    const check = await spawnAsyncCapped(opts.toolchain.bloodBin, ["--json", "check"], workDir, env, remaining());
    if (check.timedOut) return makeTimeout(opts.toolchain, start, check.stdout, check.stderr);

    if (check.status !== 0) {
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
        diagnostics: extractDiagnosticsFromOutput(check.stdout, check.stderr),
        rawStdout: check.stdout,
        rawStderr: check.stderr,
      };
    }

    let lintWarnings = 0;
    if (opts.runLint) {
      const lint = await spawnAsyncCapped(opts.toolchain.bloodBin, ["--json", "lint"], workDir, env, remaining());
      lintWarnings = extractDiagnosticsFromOutput(lint.stdout, lint.stderr).length;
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
        rawStdout: check.stdout,
        rawStderr: check.stderr,
      };
    }

    const baseTest = await spawnAsyncCapped(
      opts.toolchain.bloodBin,
      ["--json", "test", "--engine", engine],
      workDir,
      env,
      remaining(),
    );
    if (baseTest.timedOut) return makeTimeout(opts.toolchain, start, baseTest.stdout, baseTest.stderr);

    const baseCounts = parseBloodTestJson(baseTest.stdout, baseTest.stderr);
    const baseOk =
      baseTest.status === 0 &&
      baseCounts.passedCount > 0 &&
      baseCounts.failedCount === 0 &&
      baseCounts.refusedCount === 0;

    if (!baseOk) {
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
        diagnostics: extractDiagnosticsFromOutput(baseTest.stdout, baseTest.stderr),
        rawStdout: baseTest.stdout,
        rawStderr: baseTest.stderr,
      };
    }

    let totalPassed = baseCounts.passedCount;
    let combinedOut = baseTest.stdout;
    let combinedErr = baseTest.stderr;
    const replayTokens = [...baseCounts.replayTokens];

    if (opts.seeds) {
      const seedTest = await spawnAsyncCapped(
        opts.toolchain.bloodBin,
        ["--json", "test", "--engine", engine, "--seeds", opts.seeds],
        workDir,
        env,
        remaining(),
      );
      if (seedTest.timedOut) return makeTimeout(opts.toolchain, start, seedTest.stdout, seedTest.stderr);

      const seedCounts = parseBloodTestJson(seedTest.stdout, seedTest.stderr);
      replayTokens.push(...seedCounts.replayTokens);
      const seedOk =
        seedTest.status === 0 &&
        seedCounts.passedCount > 0 &&
        seedCounts.failedCount === 0 &&
        seedCounts.refusedCount === 0;

      if (!seedOk) {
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
          diagnostics: extractDiagnosticsFromOutput(seedTest.stdout, seedTest.stderr),
          rawStdout: seedTest.stdout,
          rawStderr: seedTest.stderr,
        };
      }
      totalPassed += seedCounts.passedCount;
      combinedOut += `\n${seedTest.stdout}`;
      combinedErr += `\n${seedTest.stderr}`;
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

/**
 * Synchronous Blood sandbox runner (used by sequential CLI benchmark grading).
 */
export function runInBloodSandbox(opts: SandboxRunOptions): SandboxResult {
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const engine = opts.engine ?? "vm";
  const { sandboxDir, workDir, cacheDir } = prepareSandbox(opts);
  const env = makeSandboxEnv(cacheDir);

  try {
    const check = spawnSync(opts.toolchain.bloodBin, ["--json", "check"], {
      cwd: workDir,
      env,
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES,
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

    let lintWarnings = 0;
    if (opts.runLint) {
      const lint = spawnSync(opts.toolchain.bloodBin, ["--json", "lint"], {
        cwd: workDir,
        env,
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: MAX_OUTPUT_BYTES,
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

    const baseTest = spawnSync(opts.toolchain.bloodBin, ["--json", "test", "--engine", engine], {
      cwd: workDir,
      env,
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES,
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

    if (opts.seeds) {
      const seedTest = spawnSync(
        opts.toolchain.bloodBin,
        ["--json", "test", "--engine", engine, "--seeds", opts.seeds],
        { cwd: workDir, env, encoding: "utf8", timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES },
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
