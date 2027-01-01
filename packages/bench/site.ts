import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunRecord, TrapCategory } from "../core/types.ts";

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
  lang: string;
  condition: string;
  compilerVersion: string;
  maxTurns: number;
  total: number;
  passAt1: number;
  passAtN: number;
  avgTurnsToPass: number | null;
  avgOutputTokens: number;
  avgTokens: number;
  totalCostUsd: number;
  avgLatencySec: number;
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

  const records = loadAllRuns(runsDir);
  // Deduplicate latest run per (provider, modelId, lang, condition, compilerVersion, taskId)
  const latestMap = new Map<string, RunRecord>();
  for (const rec of records) {
    const dk = `${rec.provider}:${rec.modelId}|${rec.lang}|${rec.condition}|${rec.compilerVersion}|${rec.taskId}`;
    latestMap.set(dk, rec);
  }
  const deduped = [...latestMap.values()];

  const allTaskIds = [...new Set(deduped.map((r) => r.taskId))].sort();
  const grouped = new Map<string, RunRecord[]>();
  for (const rec of deduped) {
    const key = `${rec.provider}:${rec.modelId}|${rec.lang}|${rec.condition}|${rec.compilerVersion}`;
    const arr = grouped.get(key) ?? [];
    arr.push(rec);
    grouped.set(key, arr);
  }

  const rows: ModelRow[] = [];
  const globalTraps: Record<string, number> = {};

  for (const [key, list] of grouped) {
    const sample = list[0];
    const total = list.length;
    const p1 = list.filter((r) => r.solvedAtTurn === 0).length;
    const solved = list.filter((r) => r.passed);
    const pn = solved.length;
    const avgTurns =
      pn > 0
        ? Math.round((solved.reduce((s, r) => s + ((r.solvedAtTurn ?? 0) + 1), 0) / pn) * 100) / 100
        : null;
    const tokens = list.reduce((s, r) => s + r.totalTokens, 0);
    const outTokens = list.reduce((s, r) => s + r.turns.reduce((ts, t) => ts + (t.completionTokens ?? 0), 0), 0);
    const cost = list.reduce((s, r) => s + r.totalCostUsd, 0);
    const latMs = list.reduce((s, r) => s + r.totalModelMs, 0);

    const trapCounts: Record<string, number> = {};
    const tasks: ModelRow["tasks"] = {};
    const maxTurns = Math.max(...list.map((r) => r.maxTurns));

    for (const r of list) {
      const lastTurn = r.turns[r.turns.length - 1];
      const allTurnTraps: string[] = [];
      // Count traps across ALL failed turns so we see what trips models on Turn 1 even if repaired later
      for (const turn of r.turns) {
        if (turn.grade.passed) continue;
        for (const tr of turn.grade.trapCategories) {
          if (tr === "none") continue;
          allTurnTraps.push(tr);
          trapCounts[tr] = (trapCounts[tr] ?? 0) + 1;
          if (r.lang === "blood") globalTraps[tr] = (globalTraps[tr] ?? 0) + 1;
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
        modelMs: r.totalModelMs,
      };
    }

    const topTraps = Object.entries(trapCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");

    rows.push({
      key,
      modelId: sample.modelId,
      provider: sample.provider,
      lang: sample.lang,
      condition: sample.condition,
      compilerVersion: sample.compilerVersion,
      maxTurns,
      total,
      passAt1: Math.round((p1 / total) * 1000) / 10,
      passAtN: Math.round((pn / total) * 1000) / 10,
      avgTurnsToPass: avgTurns,
      avgOutputTokens: Math.round(outTokens / total),
      avgTokens: Math.round(tokens / total),
      totalCostUsd: Math.round(cost * 10000) / 10000,
      avgLatencySec: Math.round((latMs / total / 1000) * 10) / 10,
      trapCounts,
      topTraps: topTraps || "none",
      tasks,
    });
  }

  rows.sort((a, b) => b.passAtN - a.passAtN || b.passAt1 - a.passAt1 || a.avgLatencySec - b.avgLatencySec);

  const payload = {
    generatedAt: new Date().toISOString(),
    totalEvaluations: deduped.length,
    taskIds: allTaskIds,
    globalBloodTraps: globalTraps,
    rows,
  };
  const summaryJson = JSON.stringify(payload, null, 2);
  writeFileSync(join(webDir, "leaderboard.json"), summaryJson, "utf8");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>BloodBench — Which AI Models Actually Write Blood?</title>
<style>
  :root { --bg:#0a0b10; --card:#131620; --border:#23283a; --fg:#e8ecf5; --muted:#8c96ad; --red:#e63946; --green:#2ecc71; --amber:#f39c12; --blue:#4ea8de; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); line-height:1.5; }
  .wrap { max-width:1240px; margin:0 auto; padding:32px 20px 72px; }
  h1 { margin:0 0 6px; font-size:2.1rem; letter-spacing:-0.025em; }
  .dot { color:var(--red); }
  .sub { color:var(--muted); margin:0 0 22px; max-width:820px; font-size:15px; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:12px; margin-bottom:20px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px 16px; }
  .kpi .lbl { font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
  .kpi .val { font-size:1.55rem; font-weight:700; margin-top:4px; }
  .kpi .hint { font-size:12px; color:var(--muted); margin-top:2px; }
  .controls { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px; }
  .btn { background:#181c29; color:var(--muted); border:1px solid var(--border); border-radius:999px; padding:5px 12px; font-size:12px; font-weight:600; cursor:pointer; }
  .btn.active { background:#e6394622; border-color:var(--red); color:#fff; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden; margin-bottom:20px; }
  .card-pad { padding:16px 18px; }
  h2 { margin:0 0 12px; font-size:1rem; letter-spacing:-0.01em; }
  table { width:100%; border-collapse:collapse; }
  th, td { text-align:left; padding:11px 13px; border-bottom:1px solid var(--border); font-size:13.5px; }
  th { color:var(--muted); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:.04em; background:#0f121b; }
  tr:last-child td { border-bottom:none; }
  .num { text-align:right; font-variant-numeric:tabular-nums; }
  .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; border:1px solid var(--border); color:var(--muted); margin-right:5px; }
  .pill.blood { border-color:#e6394666; color:#ff808b; background:#e6394614; }
  .pill.rust { border-color:#f39c1266; color:#f9c46b; background:#f39c1214; }
  .bar-wrap { width:84px; height:7px; background:#1e2334; border-radius:999px; overflow:hidden; display:inline-block; vertical-align:middle; margin-right:7px; }
  .bar-fill { height:100%; background:linear-gradient(90deg,var(--red),var(--green)); }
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
  <h1>BloodBench<span class="dot">.</span></h1>
  <p class="sub">Zero-contamination coding benchmark for <strong>Blood</strong> (<code>v0.0.29</code>) vs. <strong>Rust</strong> — measuring one-shot (<code>Pass@1</code>), compiler-feedback self-repair (<code>Pass@3</code>), pinned <code>SKILL.md</code> lift, and compiler failure traps via deterministic BIR VM + <code>std.Tape</code> hidden grading.</p>

  <div class="kpis" id="kpis"></div>

  <div class="controls" id="filters">
    <button class="btn active" data-suite="all">All Tasks</button>
    <button class="btn" data-suite="hard">Hard Suite (T16–T25)</button>
    <button class="btn" data-suite="pilot">Core Suite (T01–T15)</button>
    <span style="width:1px;background:var(--border);margin:0 4px"></span>
    <button class="btn active" data-filter="all">All Modes</button>
    <button class="btn" data-filter="blood">Blood Only</button>
    <button class="btn" data-filter="rust">Rust Only</button>
    <button class="btn" data-filter="with-skill">Blood (with SKILL.md)</button>
    <button class="btn" data-filter="no-skill">Blood (no SKILL.md)</button>
    <span style="width:1px;background:var(--border);margin:0 4px"></span>
    <button class="btn active" data-sort="passAtN">Sort: Pass@3</button>
    <button class="btn" data-sort="passAt1">Sort: Pass@1 (1-shot)</button>
  </div>

  <div class="card" id="board"></div>
  <div class="card card-pad" id="heatmap-card" style="display:none">
    <h2>Per-Task Pass Matrix (T1 = Pass@1, T2/T3 = Repaired, X = Failed)</h2>
    <div style="overflow-x:auto" id="heatmap"></div>
  </div>
  <div class="card card-pad" id="traps-card" style="display:none">
    <h2>Blood Failure Trap Taxonomy (Failed Attempts in Selected Suite)</h2>
    <div id="traps"></div>
  </div>
</div>

<script>
const DATA = ${summaryJson};
let activeSuite = "all";
let activeFilter = "all";
let activeSort = "passAtN";

function isHardTask(id) {
  const n = Number((id.match(/^T(\\d+)/) || [])[1] || 0);
  return n >= 16;
}

function getSuiteTaskIds() {
  if (activeSuite === "hard") return DATA.taskIds.filter(isHardTask);
  if (activeSuite === "pilot") return DATA.taskIds.filter(id => !isHardTask(id));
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
    const topTraps = Object.entries(trapCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => \`\${k} (\${v})\`).join(", ");
    projected.push({
      ...r,
      maxTurns,
      total,
      passAt1: Math.round((p1 / total) * 1000) / 10,
      passAtN: Math.round((pn / total) * 1000) / 10,
      avgTurnsToPass: avgTurns,
      avgOutputTokens: Math.round(outTok / total),
      avgLatencySec: Math.round((latMs / total / 1000) * 10) / 10,
      trapCounts,
      topTraps: topTraps || "none",
    });
  }
  if (activeSort === "passAt1") {
    projected.sort((a, b) => b.passAt1 - a.passAt1 || b.passAtN - a.passAtN || a.avgLatencySec - b.avgLatencySec);
  } else {
    projected.sort((a, b) => b.passAtN - a.passAtN || b.passAt1 - a.passAt1 || a.avgLatencySec - b.avgLatencySec);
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

function renderKpis(projected, taskIds) {
  const bloodWith = projected.filter(r => r.lang === "blood" && r.condition === "with-skill");
  const bloodNo = projected.filter(r => r.lang === "blood" && r.condition === "no-skill");
  const rust = projected.filter(r => r.lang === "rust");
  const bestBlood = [...bloodWith].sort((a, b) => b.passAtN - a.passAtN || b.passAt1 - a.passAt1)[0];
  const avgWith = bloodWith.length ? (bloodWith.reduce((s, r) => s + r.passAt1, 0) / bloodWith.length).toFixed(1) : "—";
  const avgNo = bloodNo.length ? (bloodNo.reduce((s, r) => s + r.passAtN, 0) / bloodNo.length).toFixed(1) : "—";
  const avgRust = rust.length ? (rust.reduce((s, r) => s + r.passAtN, 0) / rust.length).toFixed(1) : "—";
  const evalCount = projected.reduce((s, r) => s + r.total, 0);
  document.getElementById("kpis").innerHTML = \`
    <div class="kpi"><div class="lbl">Top Blood (with SKILL.md)</div><div class="val" style="color:var(--green)">\${bestBlood ? bestBlood.passAtN + "%" : "—"}</div><div class="hint">\${bestBlood ? bestBlood.modelId + " (Pass@1: " + bestBlood.passAt1 + "%)" : "No runs yet"}</div></div>
    <div class="kpi"><div class="lbl">Blood Avg Pass@1 (with SKILL)</div><div class="val">\${avgWith}%</div><div class="hint">\${bloodNo.length ? "no-skill Pass@3: " + avgNo + "%" : "Across " + bloodWith.length + " models"}</div></div>
    <div class="kpi"><div class="lbl">Rust Baseline Avg Pass@3</div><div class="val" style="color:var(--amber)">\${avgRust}%</div><div class="hint">Identical tasks in cargo test</div></div>
    <div class="kpi"><div class="lbl">Graded Evaluations (Slice)</div><div class="val">\${evalCount}</div><div class="hint">\${taskIds.length} distinct tasks · \${projected.length} model slices</div></div>
  \`;
}

function render() {
  const taskIds = getSuiteTaskIds();
  const projected = projectRows(taskIds);
  renderKpis(projected, taskIds);
  const rows = filterRows(projected);
  const board = document.getElementById("board");
  if (!rows.length) {
    board.innerHTML = '<div class="empty">No runs match this filter yet. Run <code>npm run bench -- run --model cli-claude:claude-opus-5-6 --lang both --condition with-skill</code> then <code>npm run bench:site</code>.</div>';
    document.getElementById("heatmap-card").style.display = "none";
    document.getElementById("traps-card").style.display = "none";
    return;
  }

  board.innerHTML = \`
    <table>
      <thead><tr>
        <th>Model</th><th>Mode</th><th>Compiler</th><th class="num">Tasks</th>
        <th class="num">Pass@1</th><th class="num">Pass@3</th><th class="num">Avg Turns</th>
        <th class="num">Avg Out Tok</th><th class="num">Avg Time</th><th>Top Traps</th>
      </tr></thead>
      <tbody>\${rows.map(r => \`
        <tr>
          <td><strong>\${r.modelId}</strong><br><span style="color:var(--muted);font-size:11px">\${r.provider}\${r.maxTurns === 1 ? " · 1-shot blind" : ""}</span></td>
          <td><span class="pill \${r.lang}">\${r.lang}</span><span class="pill">\${r.condition}</span></td>
          <td><code>\${r.compilerVersion}</code></td>
          <td class="num">\${r.total}</td>
          <td class="num"><strong>\${r.passAt1}%</strong></td>
          <td class="num">\${r.maxTurns === 1 ? '<span style="color:var(--muted);font-size:12px">1-shot only</span>' : \`<span class="bar-wrap"><span class="bar-fill" style="width:\${r.passAtN}%"></span></span><strong>\${r.passAtN}%</strong>\`}</td>
          <td class="num">\${r.avgTurnsToPass ?? "—"}</td>
          <td class="num">\${r.avgOutputTokens || "—"}</td>
          <td class="num">\${r.avgLatencySec ? r.avgLatencySec + "s" : "—"}</td>
          <td style="color:var(--muted);font-size:12px">\${r.topTraps}</td>
        </tr>
      \`).join("")}</tbody>
    </table>
  \`;

  // Per-task heatmap
  const hcard = document.getElementById("heatmap-card");
  hcard.style.display = "block";
  const ths = taskIds.map(id => \`<th class="num" title="\${id}">\${id.split("-")[0]}</th>\`).join("");
  const hrows = rows.map(r => {
    const cells = taskIds.map(id => {
      const t = r.tasks[id];
      if (!t) return '<td class="num" style="color:var(--muted)">·</td>';
      if (!t.passed) return \`<td class="num"><span class="cell fail" title="\${t.stage}: \${t.traps.join(', ')}">X</span></td>\`;
      const cls = t.solvedAtTurn === 0 ? "t1" : t.solvedAtTurn === 1 ? "t2" : "t3";
      return \`<td class="num"><span class="cell \${cls}">T\${(t.solvedAtTurn ?? 0) + 1}</span></td>\`;
    }).join("");
    return \`<tr><td><strong>\${r.modelId}</strong> <span class="pill \${r.lang}">\${r.lang}</span> <span class="pill">\${r.condition}</span></td>\${cells}</tr>\`;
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
        <div class="trap-name">\${name}</div>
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
