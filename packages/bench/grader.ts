import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { runInBloodSandbox } from "../core/sandbox.ts";
import { classifyTraps, extractDiagnosticsFromOutput } from "../core/taxonomy.ts";
import type { ToolchainHandle } from "../core/toolchain.ts";
import type { GradeResult, TaskSpec } from "../core/types.ts";

export function gradeBloodSolution(opts: {
  toolchain: ToolchainHandle;
  taskDir: string;
  spec: TaskSpec;
  solutionCode: string;
  timeoutMs?: number;
}): GradeResult {
  const start = Date.now();
  const forbidden = opts.spec.bloodChecks.forbiddenImports ?? ["std.os.Libc", "std.os.exit", "extern "];
  for (const bad of forbidden) {
    if (opts.solutionCode.includes(bad)) {
      return {
        passed: false,
        stage: "capability",
        checkOk: false,
        lintWarnings: 0,
        testsPassed: 0,
        testsFailed: 1,
        durationMs: Date.now() - start,
        trapCategories: ["capability_violation"],
        diagnostics: [{ severity: "error", message: `Forbidden capability/API used: ${bad}` }],
        rawStdout: "",
        rawStderr: `Forbidden capability/API used: ${bad}`,
      };
    }
  }

  for (const reqPat of opts.spec.bloodChecks.requiredPatterns ?? []) {
    if (!new RegExp(reqPat).test(opts.solutionCode)) {
      return {
        passed: false,
        stage: "check",
        checkOk: false,
        lintWarnings: 0,
        testsPassed: 0,
        testsFailed: 1,
        durationMs: Date.now() - start,
        trapCategories: ["syntax_or_type_error"],
        diagnostics: [{ severity: "error", message: `Solution missing required language construct matching /${reqPat}/` }],
        rawStdout: "",
        rawStderr: `Solution missing required language construct matching /${reqPat}/`,
      };
    }
  }

  const res = runInBloodSandbox({
    toolchain: opts.toolchain,
    templateDir: join(opts.taskDir, "blood"),
    files: { [opts.spec.solutionFile.blood]: opts.solutionCode },
    mode: "test",
    engine: opts.spec.bloodChecks.engine,
    seeds: opts.spec.bloodChecks.seeds,
    runLint: true,
    timeoutMs: opts.timeoutMs ?? 60_000,
  });

  return {
    passed: res.ok,
    stage: res.stage,
    checkOk: res.checkOk,
    lintWarnings: res.lintWarnings,
    testsPassed: res.testsPassed,
    testsFailed: res.testsFailed,
    durationMs: res.durationMs,
    trapCategories: classifyTraps(opts.solutionCode, res.diagnostics, res.stage, `${res.rawStdout}\n${res.rawStderr}`),
    diagnostics: res.diagnostics,
    rawStdout: res.rawStdout,
    rawStderr: res.rawStderr,
  };
}

export function gradeRustSolution(opts: {
  taskDir: string;
  spec: TaskSpec;
  solutionCode: string;
  timeoutMs?: number;
}): GradeResult {
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const workDir = mkdtempSync(join(tmpdir(), `bloodbench-rust-${opts.spec.id}-`));

  try {
    cpSync(join(opts.taskDir, "rust"), workDir, { recursive: true });
    const targetFile = resolve(workDir, opts.spec.solutionFile.rust);
    mkdirSync(dirname(targetFile), { recursive: true });
    writeFileSync(targetFile, opts.solutionCode, "utf8");

    const run = spawnSync("cargo", ["test", "--quiet"], {
      cwd: workDir,
      encoding: "utf8",
      timeout: timeoutMs,
    });

    if (run.error && (run.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
      return {
        passed: false,
        stage: "timeout",
        checkOk: false,
        lintWarnings: 0,
        testsPassed: 0,
        testsFailed: 1,
        durationMs: Date.now() - start,
        trapCategories: ["timeout"],
        diagnostics: [{ severity: "error", message: "cargo test timed out" }],
        rawStdout: run.stdout ?? "",
        rawStderr: run.stderr ?? "",
      };
    }

    const out = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    let passedCount = 0;
    let failedCount = 0;
    for (const m of out.matchAll(/(\d+)\s+passed;\s+(\d+)\s+failed/g)) {
      passedCount += Number(m[1]);
      failedCount += Number(m[2]);
    }
    if (passedCount === 0 && failedCount === 0 && run.status === 0) passedCount = 1;
    if (failedCount === 0 && run.status !== 0) failedCount = 1;

    if (run.status !== 0) {
      const isCompile = /error\[E\d+\]|could not compile/i.test(out);
      const diags = extractDiagnosticsFromOutput(run.stdout ?? "", run.stderr ?? "");
      return {
        passed: false,
        stage: isCompile ? "check" : "test",
        checkOk: !isCompile,
        lintWarnings: 0,
        testsPassed: passedCount,
        testsFailed: failedCount,
        durationMs: Date.now() - start,
        trapCategories: [isCompile ? "syntax_or_type_error" : "logic_or_property_fail"],
        diagnostics: diags,
        rawStdout: run.stdout ?? "",
        rawStderr: run.stderr ?? "",
      };
    }

    return {
      passed: true,
      stage: "passed",
      checkOk: true,
      lintWarnings: 0,
      testsPassed: passedCount,
      testsFailed: 0,
      durationMs: Date.now() - start,
      trapCategories: ["none"],
      diagnostics: [],
      rawStdout: run.stdout ?? "",
      rawStderr: run.stderr ?? "",
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function loadTaskSpec(taskDir: string): TaskSpec {
  return JSON.parse(readFileSync(join(taskDir, "task.json"), "utf8")) as TaskSpec;
}
