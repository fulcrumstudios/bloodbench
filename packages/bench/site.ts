import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunRecord } from "../core/types.ts";

interface TaskSummary {
  passed: boolean;
  solvedAtTurn: number | null;
  maxTurns: number;
  stage: string;
  traps: string[];
  allTurnTraps: string[];
  outputTokens: number;
  modelMs: number;
}

interface ModelRow {
  key: string;
  modelId: string;
  provider: string;
  protocol: "per-task-3turn" | "batched-10task-1shot";
  lang: string;
  condition: string;
  compilerVersion: string;
  maxTurns: number;
  total: number;
  p1Count: number;
  pnCount: number;
  passAt1: number;
  passAtN: number;
  avgTurnsToPass: number | null;
  avgOutputTokens: number;
  avgLatencySec: number | null;
  trapCounts: Record<string, number>;
  topTraps: string;
  tasks: Record<string, TaskSummary>;
}

export function loadAllRuns(runsDir: string): RunRecord[] {
  if (!existsSync(runsDir)) return [];
  const records: RunRecord[] = [];
  for (const file of readdirSync(runsDir).sort()) {
    if (!file.endsWith(".jsonl")) continue;
    const raw = readFileSync(join(runsDir, file), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        records.push(JSON.parse(t) as RunRecord);
      } catch {
        // skip malformed line
      }
    }
  }
  return records;
}

export function buildLeaderboardSite(rootDir: string): { htmlPath: string; rowCount: number } {
  const runsDir = join(rootDir, "runs");
  const webDir = join(rootDir, "web", "bench");
  mkdirSync(webDir, { recursive: true });

  const existingJsonPath = join(webDir, "leaderboard.json");
  const existingRows = new Map<string, ModelRow>();
  if (existsSync(existingJsonPath)) {
    try {
      const prev = JSON.parse(readFileSync(existingJsonPath, "utf8")) as { rows?: Array<ModelRow & { avgTokens?: number; totalCostUsd?: number }> };
      for (const r of prev.rows ?? []) {
        const { avgTokens: _a, totalCostUsd: _c, ...clean } = r;
        existingRows.set(clean.key, clean);
      }
    } catch {
      // ignore unreadable previous snapshot
    }
  }

  const records = loadAllRuns(runsDir);
  // Deduplicate latest run per (provider, modelId, lang, condition, compilerVersion, taskId)
  const latestMap = new Map<string, RunRecord>();
  for (const rec of records) {
    const dk = `${rec.provider}:${rec.modelId}|${rec.lang}|${rec.condition}|${rec.compilerVersion}|${rec.taskId}`;
    latestMap.set(dk, rec);
  }
  const deduped = [...latestMap.values()];

  const grouped = new Map<string, RunRecord[]>();
  for (const rec of deduped) {
    const key = `${rec.provider}:${rec.modelId}|${rec.lang}|${rec.condition}|${rec.compilerVersion}`;
    const arr = grouped.get(key) ?? [];
    arr.push(rec);
    grouped.set(key, arr);
  }

  const mergedRows = new Map<string, ModelRow>(existingRows);
  for (const [key, list] of grouped) {
    const sample = list[0];
    const prevRow = existingRows.get(key);
    const tasks: ModelRow["tasks"] = { ...(prevRow?.tasks ?? {}) };
    const maxTurns = Math.max(prevRow?.maxTurns ?? 1, ...list.map((r) => r.maxTurns));
    const protocol: ModelRow["protocol"] =
      prevRow?.protocol ??
      (sample.provider === "t3-antigravity" || (maxTurns === 1 && list.every((r) => r.totalTokens === 0))
        ? "batched-10task-1shot"
        : "per-task-3turn");

    for (const r of list) {
      const lastTurn = r.turns[r.turns.length - 1];
      const allTurnTraps: string[] = [];
      for (const turn of r.turns) {
        if (turn.grade.passed) continue;
        for (const tr of turn.grade.trapCategories) {
          if (tr !== "none") allTurnTraps.push(tr);
        }
      }
      tasks[r.taskId] = {
        passed: r.passed,
        solvedAtTurn: r.solvedAtTurn,
        maxTurns: r.maxTurns,
        stage: lastTurn?.grade.stage ?? "unknown",
        traps: r.finalTraps,
        allTurnTraps,
        outputTokens: r.turns.reduce((ts, t) => ts + (t.completionTokens ?? 0), 0),
        modelMs: protocol === "batched-10task-1shot" ? 0 : r.totalModelMs,
      };
    }

    const taskVals = Object.values(tasks);
    const total = taskVals.length;
    const p1 = taskVals.filter((t) => t.solvedAtTurn === 0).length;
    const solved = taskVals.filter((t) => t.passed);
    const pn = solved.length;
    const avgTurns =
      pn > 0 ? Math.round((solved.reduce((s, t) => s + ((t.solvedAtTurn ?? 0) + 1), 0) / pn) * 100) / 100 : null;
    const outTokens = taskVals.reduce((s, t) => s + (t.outputTokens ?? 0), 0);
    const latMs = taskVals.reduce((s, t) => s + (t.modelMs ?? 0), 0);
    const trapCounts: Record<string, number> = {};
    for (const t of taskVals) {
      for (const tr of t.allTurnTraps ?? []) trapCounts[tr] = (trapCounts[tr] ?? 0) + 1;
    }
    const topTraps = Object.entries(trapCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");

    mergedRows.set(key, {
      key,
      modelId: sample.modelId,
      provider: sample.provider,
      protocol,
      lang: sample.lang,
      condition: sample.condition,
      compilerVersion: sample.compilerVersion,
      maxTurns,
      total,
      p1Count: p1,
      pnCount: pn,
      passAt1: Math.round((p1 / total) * 1000) / 10,
      passAtN: Math.round((pn / total) * 1000) / 10,
      avgTurnsToPass: avgTurns,
      avgOutputTokens: Math.round(outTokens / total),
      avgLatencySec: protocol === "batched-10task-1shot" ? null : Math.round((latMs / total / 1000) * 10) / 10,
      trapCounts,
      topTraps: topTraps || "none",
      tasks,
    });
  }

  const rows = [...mergedRows.values()];
  const globalTraps: Record<string, number> = {};
  const allTaskIdSet = new Set<string>();
  let totalEvaluations = 0;
  for (const r of rows) {
    totalEvaluations += r.total;
    for (const id of Object.keys(r.tasks)) allTaskIdSet.add(id);
    if (r.lang === "blood") {
      for (const [k, v] of Object.entries(r.trapCounts)) globalTraps[k] = (globalTraps[k] ?? 0) + v;
    }
  }
  const allTaskIds = [...allTaskIdSet].sort();

  const tasksDir = join(rootDir, "packages", "bench", "tasks");
  const totalTasksInSuite = existsSync(tasksDir)
    ? readdirSync(tasksDir, { withFileTypes: true }).filter((d) => d.isDirectory() && /^T\d+/.test(d.name)).length
    : 25;

  rows.sort(
    (a, b) =>
      b.passAtN - a.passAtN ||
      b.passAt1 - a.passAt1 ||
      (a.avgLatencySec ?? 9999) - (b.avgLatencySec ?? 9999),
  );

  const payload = {
    generatedAt: new Date().toISOString(),
    totalTasksInSuite,
    evaluatedTaskCount: allTaskIds.length,
    runsPerTask: 1,
    totalEvaluations,
    taskIds: allTaskIds,
    globalBloodTraps: globalTraps,
    rows,
  };
  const summaryJson = JSON.stringify(payload, null, 2);
  const safeEmbeddedJson = summaryJson.replace(/</g, "\\u003c");
  writeFileSync(join(webDir, "leaderboard.json"), summaryJson, "utf8");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>BloodBench — AI Coding Benchmark for Blood (v0.0.29) vs. Rust</title>
<style>
  :root { --bg:#0a0b10; --card:#131620; --border:#23283a; --fg:#e8ecf5; --muted:#8c96ad; --red:#e63946; --green:#2ecc71; --amber:#f39c12; --blue:#4ea8de; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); line-height:1.5; }
  .wrap { max-width:1240px; margin:0 auto; padding:24px 20px 72px; }
  .topnav { display:flex; gap:12px; flex-wrap:wrap; align-items:center; margin-bottom:18px; font-size:13px; }
  .topnav a { color:var(--muted); text-decoration:none; padding:4px 10px; border:1px solid var(--border); border-radius:999px; }
  .topnav a:hover { color:#fff; border-color:#3a4360; }
  .topnav a.current { color:#fff; border-color:var(--red); background:#e639461a; }
  h1 { margin:0 0 6px; font-size:2.1rem; letter-spacing:-0.025em; }
  .dot { color:var(--red); }
  .sub { color:var(--muted); margin:0 0 18px; max-width:900px; font-size:15px; }
  .callout { background:#111521; border:1px solid var(--border); border-left:3px solid var(--amber); border-radius:8px; padding:11px 14px; font-size:13px; color:#c8d0e3; margin-bottom:18px; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; margin-bottom:20px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px 16px; }
  .kpi .lbl { font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
  .kpi .val { font-size:1.5rem; font-weight:700; margin-top:4px; }
  .kpi .hint { font-size:12px; color:var(--muted); margin-top:2px; }
  .controls { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px; }
  .btn { background:#181c29; color:var(--muted); border:1px solid var(--border); border-radius:999px; padding:5px 12px; font-size:12px; font-weight:600; cursor:pointer; }
  .btn.active { background:#e6394622; border-color:var(--red); color:#fff; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden; margin-bottom:20px; }
  .card-pad { padding:16px 18px; }
  h2 { margin:0 0 8px; font-size:1rem; letter-spacing:-0.01em; }
  .sec-note { color:var(--muted); font-size:12.5px; margin:0 0 12px; }
  table { width:100%; border-collapse:collapse; }
  th, td { text-align:left; padding:10px 13px; border-bottom:1px solid var(--border); font-size:13px; }
  th { color:var(--muted); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:.04em; background:#0f121b; }
  tr:last-child td { border-bottom:none; }
  .num { text-align:right; font-variant-numeric:tabular-nums; }
  .ci { display:block; font-size:10.5px; color:var(--muted); font-weight:400; }
  .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; border:1px solid var(--border); color:var(--muted); margin-right:5px; }
  .pill.blood { border-color:#e6394666; color:#ff808b; background:#e6394614; }
  .pill.rust { border-color:#f39c1266; color:#f9c46b; background:#f39c1214; }
  .bar-wrap { width:72px; height:7px; background:#1e2334; border-radius:999px; overflow:hidden; display:inline-block; vertical-align:middle; margin-right:7px; }
  .bar-fill { display:block; height:100%; background:linear-gradient(90deg,var(--red),var(--green)); }
  .cell { display:inline-block; min-width:34px; text-align:center; padding:2px 6px; border-radius:5px; font-size:11px; font-family:ui-monospace,monospace; font-weight:600; }
  .cell.t1 { background:#2ecc7126; color:#7ff0ac; border:1px solid #2ecc7155; }
  .cell.t2 { background:#4ea8de24; color:#8fd0f7; border:1px solid #4ea8de55; }
  .cell.t3 { background:#f39c1224; color:#f8c775; border:1px solid #f39c1255; }
  .cell.fail { background:#e6394624; color:#ff8a94; border:1px solid #e6394655; }
  .trap-row { display:flex; align-items:center; gap:10px; margin-bottom:8px; font-size:13px; }
  .trap-name { width:180px; font-family:ui-monospace,monospace; font-size:12px; color:var(--muted); }
  .trap-bar-bg { flex:1; height:10px; background:#1c2132; border-radius:999px; overflow:hidden; }
  .trap-bar-fg { height:100%; background:var(--red); border-radius:999px; }
  code { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; background:#1c2030; padding:2px 6px; border-radius:4px; }
  .empty { padding:36px; text-align:center; color:var(--muted); }
</style>
</head>
<body>
<div class="wrap">
  <nav class="topnav">
    <a class="current" href="./">BloodBench Leaderboard</a>
    <a href="https://blood-repro.fly.dev/" target="_blank" rel="noopener">Blood Repro Workbench ↗</a>
    <a href="https://github.com/fulcrumstudios/bloodbench" target="_blank" rel="noopener">GitHub Repo ↗</a>
    <a href="https://github.com/fulcrumstudios/bloodbench/blob/main/docs/methodology.md" target="_blank" rel="noopener">Methodology ↗</a>
    <a href="./leaderboard.json" target="_blank" rel="noopener">Raw JSON ↗</a>
  </nav>

  <h1>BloodBench<span class="dot">.</span></h1>
  <p class="sub">Coding benchmark for <strong>Blood</strong> (<code>v0.0.29</code>, launched Dec 12, 2026) vs. <strong>Rust</strong> — testing release-pinned <code>SKILL.md</code> lift, compiler-feedback self-repair (<code>Pass@3</code>), and failure trap taxonomy across <strong>${totalTasksInSuite} verified tasks</strong> (<strong>${allTaskIds.length} evaluated</strong>, 1 run per task).</p>

  <div class="callout">
    <strong>Methodological notes:</strong> (1) With pinned <code>SKILL.md</code>, frontier models reach 87–100% Pass@1 and 100% Pass@3 on the current 30-task suite, so this v0.2 board primarily measures <em>SKILL.md lift</em> (<strong>3/30 → 30/30 Pass@1</strong> across matched frontier pairs), <em>token/latency overhead</em>, and <em>local-model readiness</em>. (2) <strong>Avg Out Tok</strong> and <strong>Avg Time</strong> include vendor CLI harness / reasoning overhead — compare <em>within-model only</em> (Blood vs. Rust). (3) On <code>T06</code> &amp; <code>T23</code>, Blood uses built-in <code>@derive(std.Json)</code> while Rust uses stdlib-only parsing (no <code>serde_json</code>); across the <strong>28 non-JSON tasks</strong>, median per-task Blood ÷ Rust output tokens are <strong>1.10×</strong> on GPT-6.3-Astra and <strong>1.67×</strong> on Claude Opus 5.6.
  </div>

  <div class="kpis" id="kpis"></div>

  <div class="controls" id="filters">
    <button class="btn active" data-suite="all">All Evaluated (${allTaskIds.length}/${totalTasksInSuite})</button>
    <button class="btn" data-suite="frontier">Frontier Suite (T26–T30)</button>
    <button class="btn" data-suite="hard">Hard Suite (T16–T25)</button>
    <button class="btn" data-suite="core">Core Suite (T01–T15)</button>
    <span style="width:1px;background:var(--border);margin:0 4px"></span>
    <button class="btn active" data-filter="all">All Modes</button>
    <button class="btn" data-filter="blood">Blood Only</button>
    <button class="btn" data-filter="rust">Rust Only</button>
    <button class="btn" data-filter="with-skill">Blood (with SKILL.md)</button>
    <button class="btn" data-filter="no-skill">Blood (no SKILL.md)</button>
    <span style="width:1px;background:var(--border);margin:0 4px"></span>
    <button class="btn active" data-sort="passAtN">Sort: Pass@3</button>
    <button class="btn" data-sort="passAt1">Sort: Pass@1</button>
  </div>

  <div class="card" id="board"></div>

  <div class="card" id="batched-card" style="display:none">
    <div class="card-pad" style="padding-bottom:8px">
      <h2>Separate Protocol: Batched Single-Shot Blind (5–10 Tasks per Prompt)</h2>
      <p class="sec-note">Evaluated via <code>grade-blind.ts</code> (Hard Suite <code>T16–T25</code> as a 10-task batch and Frontier Suite <code>T26–T30</code> as a 5-task batch, single-shot blind with no compiler feedback). Per-task latency and token counts are not directly comparable to per-task 3-turn CLI runs and are intentionally omitted.</p>
    </div>
    <div id="batched-board"></div>
  </div>

  <div class="card card-pad" id="heatmap-card" style="display:none">
    <h2>Per-Task Pass Matrix (T1 = Pass@1, T2/T3 = Repaired, X = Failed · 1 run/task)</h2>
    <div style="overflow-x:auto" id="heatmap"></div>
  </div>
  <div class="card card-pad" id="traps-card" style="display:none">
    <h2>Heuristic Blood Failure Trap Counts (Failed Turns in Selected Suite)</h2>
    <div id="traps"></div>
  </div>
</div>

<script>
const DATA = ${safeEmbeddedJson};
let activeSuite = "all";
let activeFilter = "all";
let activeSort = "passAtN";

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wilson95(k, n) {
  if (!n) return "";
  const z = 1.96;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  const lo = Math.max(0, Math.round((center - half) * 100));
  const hi = Math.min(100, Math.round((center + half) * 100));
  return lo + "–" + hi + "%";
}

function taskNum(id) {
  return Number((id.match(/^T(\\d+)/) || [])[1] || 0);
}

function getSuiteTaskIds() {
  if (activeSuite === "frontier") return DATA.taskIds.filter(id => taskNum(id) >= 26);
  if (activeSuite === "hard") return DATA.taskIds.filter(id => { const n = taskNum(id); return n >= 16 && n <= 25; });
  if (activeSuite === "core") return DATA.taskIds.filter(id => taskNum(id) <= 15);
  return DATA.taskIds;
}

function projectRows(taskIds) {
  const allowed = new Set(taskIds);
  const projected = [];
  for (const r of DATA.rows) {
    const entries = Object.entries(r.tasks).filter(([id]) => allowed.has(id));
    if (!entries.length) continue;
    const total = entries.length;
    const p1 = entries.filter(([, t]) => t.solvedAtTurn === 0).length;
    const solved = entries.filter(([, t]) => t.passed);
    const pn = solved.length;
    const avgTurns = pn > 0 ? Math.round((solved.reduce((s, [, t]) => s + ((t.solvedAtTurn ?? 0) + 1), 0) / pn) * 100) / 100 : null;
    const outTok = entries.reduce((s, [, t]) => s + (t.outputTokens || 0), 0);
    const latMs = entries.reduce((s, [, t]) => s + (t.modelMs || 0), 0);
    const maxTurns = Math.max(...entries.map(([, t]) => t.maxTurns || r.maxTurns || 3));
    const trapCounts = {};
    for (const [, t] of entries) {
      for (const tr of (t.allTurnTraps || [])) trapCounts[tr] = (trapCounts[tr] || 0) + 1;
    }
    const topTraps = Object.entries(trapCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + " (" + v + ")").join(", ");
    projected.push({
      ...r,
      maxTurns,
      total,
      p1Count: p1,
      pnCount: pn,
      passAt1: Math.round((p1 / total) * 1000) / 10,
      passAtN: Math.round((pn / total) * 1000) / 10,
      avgTurnsToPass: avgTurns,
      avgOutputTokens: Math.round(outTok / total),
      avgLatencySec: r.protocol === "batched-10task-1shot" ? null : Math.round((latMs / total / 1000) * 10) / 10,
      trapCounts,
      topTraps: topTraps || "none",
    });
  }
  if (activeSort === "passAt1") {
    projected.sort((a, b) => b.passAt1 - a.passAt1 || b.passAtN - a.passAtN || (a.avgLatencySec ?? 9999) - (b.avgLatencySec ?? 9999));
  } else {
    projected.sort((a, b) => b.passAtN - a.passAtN || b.passAt1 - a.passAt1 || (a.avgLatencySec ?? 9999) - (b.avgLatencySec ?? 9999));
  }
  return projected;
}

function filterRows(projected) {
  if (activeFilter === "blood") return projected.filter(r => r.lang === "blood");
  if (activeFilter === "rust") return projected.filter(r => r.lang === "rust");
  if (activeFilter === "with-skill") return projected.filter(r => r.lang === "blood" && r.condition === "with-skill");
  if (activeFilter === "no-skill") return projected.filter(r => r.lang === "blood" && r.condition === "no-skill");
  return projected;
}

function computeMatchedSkillLift(taskIds) {
  // Strictly matched (modelId, taskId) pairs comparing Pass@1 with-skill vs no-skill
  const allowed = new Set(taskIds);
  const withRows = DATA.rows.filter(r => r.lang === "blood" && r.condition === "with-skill" && r.protocol === "per-task-3turn");
  const noRows = DATA.rows.filter(r => r.lang === "blood" && r.condition === "no-skill" && r.protocol === "per-task-3turn");
  let pairs = 0, withP1 = 0, noP1 = 0, withP3 = 0, noP3 = 0;
  const models = new Set();
  for (const nr of noRows) {
    const wr = withRows.find(r => r.modelId === nr.modelId);
    if (!wr) continue;
    for (const id of Object.keys(nr.tasks)) {
      if (!allowed.has(id) || !wr.tasks[id]) continue;
      pairs++;
      models.add(nr.modelId);
      if (wr.tasks[id].solvedAtTurn === 0) withP1++;
      if (nr.tasks[id].solvedAtTurn === 0) noP1++;
      if (wr.tasks[id].passed) withP3++;
      if (nr.tasks[id].passed) noP3++;
    }
  }
  return { pairs, withP1, noP1, withP3, noP3, modelCount: models.size };
}

function renderKpis(projected, taskIds) {
  const lift = computeMatchedSkillLift(taskIds);
  const perTask = projected.filter(r => r.protocol === "per-task-3turn");
  const bloodWith = perTask.filter(r => r.lang === "blood" && r.condition === "with-skill");
  const rust = perTask.filter(r => r.lang === "rust");
  const bestBlood = [...bloodWith].sort((a, b) => b.passAt1 - a.passAt1 || b.total - a.total)[0];
  const evalCount = projected.reduce((s, r) => s + r.total, 0);

  const liftVal = lift.pairs
    ? \`\${lift.noP1}/\${lift.pairs} → \${lift.withP1}/\${lift.pairs}\`
    : "Pilot only";
  const liftHint = lift.pairs
    ? \`Matched Pass@1 (\${lift.modelCount} frontier models) · Pass@3: \${lift.noP3}/\${lift.pairs} → \${lift.withP3}/\${lift.pairs}\`
    : "Switch to All or Pilot Suite to view matched no-skill ablation";

  const rustSumP1 = rust.reduce((s, r) => s + r.p1Count, 0);
  const rustSumN = rust.reduce((s, r) => s + r.total, 0);

  document.getElementById("kpis").innerHTML = \`
    <div class="kpi"><div class="lbl">SKILL.md Lift (Matched Pass@1)</div><div class="val" style="color:var(--green)">\${esc(liftVal)}</div><div class="hint">\${esc(liftHint)}</div></div>
    <div class="kpi"><div class="lbl">Top Frontier Blood (with SKILL)</div><div class="val">\${bestBlood ? esc(bestBlood.p1Count + "/" + bestBlood.total + " (" + bestBlood.passAt1 + "%)") : "—"}</div><div class="hint">\${bestBlood ? esc(bestBlood.modelId + " · 95% CI " + wilson95(bestBlood.p1Count, bestBlood.total)) : "No per-task runs in slice"}</div></div>
    <div class="kpi"><div class="lbl">Rust Baseline (Pooled Pass@1)</div><div class="val" style="color:var(--amber)">\${rustSumN ? esc(rustSumP1 + "/" + rustSumN + " (" + Math.round((rustSumP1 / rustSumN) * 100) + "%)") : "—"}</div><div class="hint">Identical tasks in cargo test (stdlib only)</div></div>
    <div class="kpi"><div class="lbl">Evaluated Coverage (Slice)</div><div class="val">\${evalCount} evals</div><div class="hint">\${taskIds.length} of \${DATA.totalTasksInSuite} verified tasks · 1 run/task</div></div>
  \`;
}

function renderTableRows(rows, isBatched) {
  return rows.map(r => \`
    <tr>
      <td><strong>\${esc(r.modelId)}</strong><br><span style="color:var(--muted);font-size:11px">\${esc(r.provider)}</span></td>
      <td><span class="pill \${esc(r.lang)}">\${esc(r.lang)}</span><span class="pill">\${esc(r.condition)}</span></td>
      <td><code>\${esc(r.compilerVersion)}</code></td>
      <td class="num">\${r.total}</td>
      <td class="num"><strong>\${r.p1Count}/\${r.total}</strong> (\${r.passAt1}%)<span class="ci">95% CI \${wilson95(r.p1Count, r.total)}</span></td>
      <td class="num">\${isBatched ? '<span style="color:var(--muted);font-size:12px">1-shot only</span>' : \`<span class="bar-wrap"><span class="bar-fill" style="width:\${r.passAtN}%"></span></span><strong>\${r.pnCount}/\${r.total}</strong> (\${r.passAtN}%)\`}</td>
      <td class="num">\${isBatched ? "1" : (r.avgTurnsToPass ?? "—")}</td>
      <td class="num">\${isBatched || !r.avgOutputTokens ? "—" : r.avgOutputTokens}</td>
      <td class="num">\${isBatched || r.avgLatencySec == null ? "—" : r.avgLatencySec + "s"}</td>
      <td style="color:var(--muted);font-size:12px">\${esc(r.topTraps)}</td>
    </tr>
  \`).join("");
}

function render() {
  const taskIds = getSuiteTaskIds();
  const projected = projectRows(taskIds);
  renderKpis(projected, taskIds);
  const rows = filterRows(projected);
  const primaryRows = rows.filter(r => r.protocol === "per-task-3turn");
  const batchedRows = rows.filter(r => r.protocol === "batched-10task-1shot");

  const board = document.getElementById("board");
  if (!primaryRows.length && !batchedRows.length) {
    board.innerHTML = '<div class="empty">No runs match this filter.</div>';
    document.getElementById("batched-card").style.display = "none";
    document.getElementById("heatmap-card").style.display = "none";
    document.getElementById("traps-card").style.display = "none";
    return;
  }

  const headHtml = \`<thead><tr>
    <th>Model</th><th>Mode</th><th>Compiler</th><th class="num">Tasks</th>
    <th class="num">Pass@1</th><th class="num">Pass@3</th><th class="num">Avg Turns</th>
    <th class="num" title="Within-model comparison only (includes CLI harness overhead)">Avg Out Tok*</th>
    <th class="num" title="Within-model comparison only (includes CLI startup)">Avg Time*</th>
    <th>Top Heuristic Traps</th>
  </tr></thead>\`;

  board.innerHTML = primaryRows.length
    ? \`<table>\${headHtml}<tbody>\${renderTableRows(primaryRows, false)}</tbody></table>\`
    : '<div class="empty">No per-task 3-turn CLI runs in this filter.</div>';

  const bcard = document.getElementById("batched-card");
  if (batchedRows.length) {
    bcard.style.display = "block";
    document.getElementById("batched-board").innerHTML = \`<table>\${headHtml}<tbody>\${renderTableRows(batchedRows, true)}</tbody></table>\`;
  } else {
    bcard.style.display = "none";
  }

  // Per-task heatmap
  const hcard = document.getElementById("heatmap-card");
  hcard.style.display = "block";
  const ths = taskIds.map(id => \`<th class="num" title="\${esc(id)}">\${esc(id.split("-")[0])}</th>\`).join("");
  const hrows = rows.map(r => {
    const cells = taskIds.map(id => {
      const t = r.tasks[id];
      if (!t) return '<td class="num" style="color:var(--muted)">·</td>';
      if (!t.passed) return \`<td class="num"><span class="cell fail" title="\${esc(t.stage + ': ' + (t.traps || []).join(', '))}">X</span></td>\`;
      const cls = t.solvedAtTurn === 0 ? "t1" : t.solvedAtTurn === 1 ? "t2" : "t3";
      return \`<td class="num"><span class="cell \${cls}">T\${(t.solvedAtTurn ?? 0) + 1}</span></td>\`;
    }).join("");
    const tag = r.protocol === "batched-10task-1shot" ? '<span class="pill">batched 1-shot</span>' : "";
    return \`<tr><td><strong>\${esc(r.modelId)}</strong> <span class="pill \${esc(r.lang)}">\${esc(r.lang)}</span> <span class="pill">\${esc(r.condition)}</span>\${tag}</td>\${cells}</tr>\`;
  }).join("");
  document.getElementById("heatmap").innerHTML = \`<table><thead><tr><th>Model / Mode</th>\${ths}</tr></thead><tbody>\${hrows}</tbody></table>\`;

  // Suite-scoped Blood Traps bar chart
  const suiteTraps = {};
  for (const r of projected) {
    if (r.lang !== "blood") continue;
    for (const [k, v] of Object.entries(r.trapCounts)) suiteTraps[k] = (suiteTraps[k] || 0) + v;
  }
  const trapEntries = Object.entries(suiteTraps).sort((a, b) => b[1] - a[1]);
  const tcard = document.getElementById("traps-card");
  if (trapEntries.length) {
    tcard.style.display = "block";
    const maxV = trapEntries[0][1];
    document.getElementById("traps").innerHTML = trapEntries.map(([name, cnt]) => \`
      <div class="trap-row">
        <div class="trap-name">\${esc(name)}</div>
        <div class="trap-bar-bg"><div class="trap-bar-fg" style="width:\${Math.round((cnt / maxV) * 100)}%"></div></div>
        <div style="width:40px;text-align:right;font-variant-numeric:tabular-nums">\${cnt}</div>
      </div>
    \`).join("");
  } else {
    tcard.style.display = "none";
  }
}

document.getElementById("filters").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.suite) {
    activeSuite = b.dataset.suite;
    for (const el of document.querySelectorAll("#filters [data-suite]")) el.classList.toggle("active", el === b);
  } else if (b.dataset.filter) {
    activeFilter = b.dataset.filter;
    for (const el of document.querySelectorAll("#filters [data-filter]")) el.classList.toggle("active", el === b);
  } else if (b.dataset.sort) {
    activeSort = b.dataset.sort;
    for (const el of document.querySelectorAll("#filters [data-sort]")) el.classList.toggle("active", el === b);
  }
  render();
};

render();
</script>
</body>
</html>
`;

  const htmlPath = join(webDir, "index.html");
  writeFileSync(htmlPath, html, "utf8");
  return { htmlPath, rowCount: rows.length };
}
