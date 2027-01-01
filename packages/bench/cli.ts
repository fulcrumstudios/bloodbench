import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureToolchain } from "../core/toolchain.ts";
import type { PromptCondition, RunRecord, TargetLang, TurnRecord } from "../core/types.ts";
import { buildInitialPrompt, buildRepairPrompt, createAdapter } from "./adapters.ts";
import { gradeBloodSolution, gradeRustSolution, loadTaskSpec } from "./grader.ts";
import { buildLeaderboardSite } from "./site.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TASKS_DIR = join(ROOT, "packages", "bench", "tasks");
const RUNS_DIR = join(ROOT, "runs");

function parseArgs(argv: string[]): { cmd: string; flags: Record<string, string> } {
  const [cmd = "help", ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const cur = rest[i];
    if (cur.startsWith("--")) {
      const eq = cur.indexOf("=");
      if (eq !== -1) {
        flags[cur.slice(2, eq)] = cur.slice(eq + 1);
      } else {
        const next = rest[i + 1];
        if (next && !next.startsWith("--")) {
          flags[cur.slice(2)] = next;
          i++;
        } else {
          flags[cur.slice(2)] = "true";
        }
      }
    }
  }
  return { cmd, flags };
}

function discoverTaskDirs(filterArg?: string): string[] {
  if (!existsSync(TASKS_DIR)) return [];
  const allow = filterArg ? new Set(filterArg.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  return readdirSync(TASKS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(TASKS_DIR, d.name, "task.json")))
    .map((d) => join(TASKS_DIR, d.name))
    .filter((p) => !allow || allow.has(loadTaskSpec(p).id))
    .sort();
}

async function cmdListTasks(): Promise<void> {
  const dirs = discoverTaskDirs();
  console.log(`Found ${dirs.length} BloodBench tasks:`);
  for (const dir of dirs) {
    const spec = loadTaskSpec(dir);
    console.log(`  ${spec.id.padEnd(22)} | ${spec.tier.padEnd(26)} | ${spec.difficulty.padEnd(6)} | ${spec.title}`);
  }
}

async function cmdVerifyTasks(bloodVersion: string, filterTask?: string): Promise<void> {
  const tc = await ensureToolchain(ROOT, bloodVersion);
  console.log(`Using Blood ${tc.version} (${tc.banner})`);
  const dirs = discoverTaskDirs(filterTask);
  let failures = 0;

  for (const dir of dirs) {
    const spec = loadTaskSpec(dir);
    const refBlood = readFileSync(join(dir, "reference", "solution.blood"), "utf8");
    const bloodPass = gradeBloodSolution({ toolchain: tc, taskDir: dir, spec, solutionCode: refBlood });

    const stubBlood = readFileSync(join(dir, "blood", spec.solutionFile.blood), "utf8");
    const bloodStub = gradeBloodSolution({ toolchain: tc, taskDir: dir, spec, solutionCode: stubBlood });

    let rustStatus = "skip";
    let rustOk = true;
    if (existsSync(join(dir, "rust", "Cargo.toml")) && existsSync(join(dir, "reference", "solution.rs"))) {
      const refRust = readFileSync(join(dir, "reference", "solution.rs"), "utf8");
      const r = gradeRustSolution({ taskDir: dir, spec, solutionCode: refRust });
      rustOk = r.passed;
      rustStatus = r.passed ? `PASS (${r.testsPassed}t, ${r.durationMs}ms)` : `FAIL@${r.stage}`;
      if (!r.passed) console.error(`  [Rust FAIL ${spec.id}]: ${r.rawStderr.slice(0, 600)}`);
    }

    const ok = bloodPass.passed && !bloodStub.passed && rustOk;
    if (!ok) failures++;

    console.log(
      `${ok ? "OK  " : "FAIL"} ${spec.id.padEnd(22)} | Blood: ${
        bloodPass.passed ? `PASS (${bloodPass.testsPassed}t, ${bloodPass.durationMs}ms)` : `FAIL@${bloodPass.stage}`
      } | Stub rej: ${!bloodStub.passed} | Rust: ${rustStatus}`,
    );
    if (!bloodPass.passed) {
      console.error(`  [Blood ref diag]: ${(bloodPass.rawStderr || bloodPass.rawStdout).slice(0, 800)}`);
    }
  }

  if (failures > 0) process.exitCode = 1;
}

async function cmdRun(flags: Record<string, string>): Promise<void> {
  const modelSpec = flags.model;
  if (!modelSpec) throw new Error("Missing --model <provider:modelId>");
  const bloodVersion = flags["blood-version"] ?? "v0.0.29";
  const condition = (flags.condition ?? "with-skill") as PromptCondition;
  const langArg = flags.lang ?? "blood";
  const langs: TargetLang[] = langArg === "both" ? ["blood", "rust"] : [langArg as TargetLang];
  const maxTurns = Number(flags["max-turns"] ?? "3");
  const filterTask = flags.tasks ?? flags.task;

  const tc = await ensureToolchain(ROOT, bloodVersion);
  const skillContent = tc.skillPath ? readFileSync(tc.skillPath, "utf8") : undefined;
  const dirs = discoverTaskDirs(filterTask);

  mkdirSync(RUNS_DIR, { recursive: true });
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}_${modelSpec.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const outFile = join(RUNS_DIR, `${runId}.jsonl`);

  for (const lang of langs) {
    const adapter = createAdapter(modelSpec, lang);
    for (const dir of dirs) {
      const spec = loadTaskSpec(dir);
      const effectiveCondition: PromptCondition = lang === "rust" ? "no-skill" : condition;
      const turns: TurnRecord[] = [];
      const basePrompt = buildInitialPrompt({ spec, lang, condition: effectiveCondition, skillContent });
      let prompt = basePrompt;
      let solvedAtTurn: number | null = null;

      for (let turn = 0; turn < maxTurns; turn++) {
        console.log(`[${spec.id}][${lang}][${effectiveCondition}] ${modelSpec} turn ${turn + 1}/${maxTurns}...`);
        const resp = await adapter.complete(prompt);
        const grade =
          lang === "blood"
            ? gradeBloodSolution({ toolchain: tc, taskDir: dir, spec, solutionCode: resp.extractedCode })
            : gradeRustSolution({ taskDir: dir, spec, solutionCode: resp.extractedCode });

        turns.push({
          turn,
          promptTokens: resp.promptTokens,
          completionTokens: resp.completionTokens,
          costUsd: resp.costUsd,
          modelLatencyMs: resp.latencyMs,
          extractedCode: resp.extractedCode,
          grade,
        });

        console.log(
          `  -> ${grade.passed ? "PASS" : `FAIL (${grade.stage}: ${grade.trapCategories.join(",")})`} in ${resp.latencyMs}ms model / ${grade.durationMs}ms grade`,
        );

        if (grade.passed) {
          solvedAtTurn = turn;
          break;
        }
        prompt = buildRepairPrompt({
          basePrompt,
          previousCode: resp.extractedCode,
          grade,
          lang,
          turn: turn + 1,
        });
      }

      const last = turns[turns.length - 1];
      const rec: RunRecord = {
        runId,
        timestamp: new Date().toISOString(),
        taskId: spec.id,
        tier: spec.tier,
        lang,
        compilerVersion: lang === "blood" ? tc.version : "rustc",
        skillSha256: lang === "blood" && effectiveCondition === "with-skill" ? tc.skillSha256 : undefined,
        condition: effectiveCondition,
        modelId: adapter.modelId,
        provider: adapter.provider,
        maxTurns,
        passed: solvedAtTurn !== null,
        solvedAtTurn,
        totalTokens: turns.reduce((s, t) => s + (t.promptTokens ?? 0) + (t.completionTokens ?? 0), 0),
        totalCostUsd: turns.reduce((s, t) => s + (t.costUsd ?? 0), 0),
        totalModelMs: turns.reduce((s, t) => s + t.modelLatencyMs, 0),
        totalGradeMs: turns.reduce((s, t) => s + t.grade.durationMs, 0),
        finalTraps: last ? last.grade.trapCategories : ["syntax_or_type_error"],
        turns,
      };
      appendFileSync(outFile, JSON.stringify(rec) + "\n", "utf8");
    }
  }

  console.log(`Saved run log to ${outFile}`);
}

async function main(): Promise<void> {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  if (cmd === "list-tasks") await cmdListTasks();
  else if (cmd === "verify-tasks") await cmdVerifyTasks(flags["blood-version"] ?? "v0.0.29", flags.task);
  else if (cmd === "run") await cmdRun(flags);
  else if (cmd === "build-site") {
    const res = buildLeaderboardSite(ROOT);
    console.log(`Built ${res.htmlPath} (${res.rowCount} leaderboard rows)`);
  } else {
    console.log(
      [
        "BloodBench CLI",
        "  node packages/bench/cli.ts list-tasks",
        "  node packages/bench/cli.ts verify-tasks [--blood-version v0.0.29] [--task <id>]",
        "  node packages/bench/cli.ts run --model <provider:model> [--lang blood|rust|both] [--condition with-skill|no-skill] [--max-turns 3] [--task <id>]",
        "  node packages/bench/cli.ts build-site",
      ].join("\n"),
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
