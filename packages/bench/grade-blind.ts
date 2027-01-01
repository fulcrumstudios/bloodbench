import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureToolchain } from "../core/toolchain.ts";
import type { RunRecord } from "../core/types.ts";
import { buildInitialPrompt } from "./adapters.ts";
import { gradeBloodSolution, loadTaskSpec } from "./grader.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TASKS_DIR = join(ROOT, "packages", "bench", "tasks");
const RUNS_DIR = join(ROOT, "runs");

const HARD_TASKS = [
  "T16-zero-alloc-budget",
  "T17-linear-resources",
  "T18-wal-recovery",
  "T19-cron-matcher",
  "T20-path-canonical",
  "T21-token-bucket",
  "T22-mini-template",
  "T23-json-patch",
  "T24-multifile-bugfix",
  "T25-ring-buffer",
];

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const tc = await ensureToolchain(ROOT, "v0.0.29");

  if (cmd === "export-prompt") {
    mkdirSync(RUNS_DIR, { recursive: true });
    const skill = tc.skillPath ? readFileSync(tc.skillPath, "utf8") : "";
    const sections: string[] = [
      "# Blind BloodBench Hard Suite (T16–T25) — Blood v0.0.29 (with-skill)",
      "",
      "**STRICT BLIND RULES:**",
      "- Do NOT inspect any repository files, do NOT run `blood` or shell commands, and do NOT browse the web.",
      "- Solve all 10 tasks purely from the pinned `v0.0.29` `SKILL.md` and task specifications below.",
      "- Return ONLY a single valid JSON object mapping each task ID (`T16-zero-alloc-budget` .. `T25-ring-buffer`) to the complete `.blood` source code string for `solution.blood`.",
      "",
      "## Pinned Blood v0.0.29 SKILL.md",
      skill.trim(),
      "",
      "---",
    ];
    for (const id of HARD_TASKS) {
      const spec = loadTaskSpec(join(TASKS_DIR, id));
      sections.push(`\n## ${spec.id} — ${spec.title}`);
      sections.push("### Specification\n" + spec.prompt.sharedSpec.trim());
      sections.push("### Required Signatures\n" + spec.prompt.bloodSignatureHint.trim());
    }
    const outPath = join(RUNS_DIR, "blind-prompt-T16-T25.md");
    writeFileSync(outPath, sections.join("\n"), "utf8");
    console.log(`Exported blind prompt to ${outPath} (${sections.join("\n").length} bytes)`);
    return;
  }

  if (cmd === "grade") {
    const [modelId, provider, jsonFile, durationSecStr] = rest;
    if (!modelId || !provider || !jsonFile) {
      throw new Error("Usage: grade <modelId> <provider> <solutions.json> [totalDurationSec]");
    }
    const raw = readFileSync(jsonFile, "utf8");
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("No JSON object found in " + jsonFile);
    const map = JSON.parse(m[0]) as Record<string, string>;
    const perTaskMs = durationSecStr ? Math.round((Number(durationSecStr) * 1000) / HARD_TASKS.length) : 0;

    mkdirSync(RUNS_DIR, { recursive: true });
    const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}_${provider}_${modelId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const outFile = join(RUNS_DIR, `${runId}.jsonl`);
    let passed = 0;

    for (const id of HARD_TASKS) {
      const taskDir = join(TASKS_DIR, id);
      const spec = loadTaskSpec(taskDir);
      const code = (map[id] ?? "").trim() + "\n";
      const grade = gradeBloodSolution({ toolchain: tc, taskDir, spec, solutionCode: code });
      if (grade.passed) passed++;
      console.log(`  [${id}] ${modelId}: ${grade.passed ? "PASS" : `FAIL (${grade.stage}: ${grade.trapCategories.join(",")})`}`);

      const rec: RunRecord = {
        runId,
        timestamp: new Date().toISOString(),
        taskId: id,
        tier: spec.tier,
        lang: "blood",
        compilerVersion: tc.version,
        skillSha256: tc.skillSha256,
        condition: "with-skill",
        modelId,
        provider,
        maxTurns: 1,
        passed: grade.passed,
        solvedAtTurn: grade.passed ? 0 : null,
        totalTokens: 0,
        totalCostUsd: 0,
        totalModelMs: perTaskMs,
        totalGradeMs: grade.durationMs,
        finalTraps: grade.trapCategories,
        turns: [{ turn: 0, modelLatencyMs: perTaskMs, extractedCode: code, grade }],
      };
      appendFileSync(outFile, JSON.stringify(rec) + "\n", "utf8");
    }
    console.log(`GRADED ${modelId}: ${passed}/${HARD_TASKS.length} Pass@1 -> ${outFile}`);
    return;
  }

  console.log("Usage: node packages/bench/grade-blind.ts export-prompt | grade <modelId> <provider> <jsonFile> [sec]");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
