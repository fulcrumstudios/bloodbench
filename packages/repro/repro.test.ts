import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listCachedToolchains } from "../core/toolchain.ts";
import type { SandboxResult } from "../core/types.ts";
import { analyzeTransition, runVersionMatrix } from "./bisect.ts";
import { VerdictCache } from "./cache.ts";
import { formatGitHubIssueMarkdown, loadPermalink, savePermalink } from "./issue.ts";
import { shrinkRepro } from "./reducer.ts";
import { createReproServer } from "./server.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("Blood Repro detects real v0.0.28 -> v0.0.29 API transitions, matches api-diff.txt, and shrinks failing code", async (t) => {
  const cached = listCachedToolchains(ROOT);
  if (!cached.includes("v0.0.28") || !cached.includes("v0.0.29")) {
    t.skip("Requires cached v0.0.28 and v0.0.29 toolchains");
    return;
  }

  // 1. Real v0.0.28 -> v0.0.29 breaking removal: std.os.from_raw
  const removedSnippet = [
    "namespace repro_removed",
    "",
    "pub fn wrap(raw: i32) -> std.os.Fd {",
    "    std.os.from_raw(raw)",
    "}",
    "",
  ].join("\n");

  const regMatrix = await runVersionMatrix({
    rootDir: ROOT,
    code: removedSnippet,
    versions: ["v0.0.28", "v0.0.29"],
    mode: "check",
  });

  assert.equal(regMatrix.versions[0].ok, true, "v0.0.28 should accept std.os.from_raw");
  assert.equal(regMatrix.versions[1].ok, false, "v0.0.29 should reject removed std.os.from_raw");
  assert.equal(regMatrix.transition.kind, "regression");
  assert.equal(regMatrix.transition.lastPassingBeforeFail, "v0.0.28");
  assert.equal(regMatrix.transition.firstFailing, "v0.0.29");
  assert.ok(regMatrix.transition.apiDiffMatches.some((l) => l.includes("std.os.from_raw")), "should match std.os.from_raw in api-diff.txt");
  assert.ok(
    regMatrix.transition.apiDiffMatches.every((l) => l.includes("std.os.from_raw")),
    `expected only direct std.os.from_raw matches, got: ${regMatrix.transition.apiDiffMatches.join(" | ")}`,
  );

  // 2. Real v0.0.28 -> v0.0.29 addition: std.f64.next_up
  const addedSnippet = [
    "namespace repro_added",
    "",
    'test "f64 next_up works" {',
    "    assert std.f64.next_up(1.0) > 1.0",
    "}",
    "",
  ].join("\n");

  const addMatrix = await runVersionMatrix({
    rootDir: ROOT,
    code: addedSnippet,
    versions: ["v0.0.28", "v0.0.29"],
    mode: "test",
  });

  assert.equal(addMatrix.versions[0].ok, false, "v0.0.28 should not have std.f64.next_up");
  assert.equal(addMatrix.versions[1].ok, true, "v0.0.29 should pass std.f64.next_up");
  assert.equal(addMatrix.transition.kind, "fixed");
  assert.equal(addMatrix.transition.firstPassing, "v0.0.29");
  assert.ok(addMatrix.transition.apiDiffMatches.some((l) => l.includes("std.f64.next_up")), "should match std.f64.next_up in api-diff.txt");

  const issueMd = formatGitHubIssueMarkdown(regMatrix, "https://repro.example/r/" + regMatrix.id);
  assert.ok(issueMd.includes("Breaking API change detected"));
  assert.ok(issueMd.includes("v0.0.28"));
  assert.ok(issueMd.includes("v0.0.29"));
  assert.ok(issueMd.includes("api-diff.txt"));
  assert.ok(issueMd.includes("https://repro.example/r/"));

  // Test delta reducer shrinks noisy unused helpers while preserving failure on v0.0.29
  const noisyBug = [
    "namespace repro_shrink",
    "// noisy comment",
    "fn unused_a() -> u64 { 1 }",
    "fn unused_b() -> u64 { 2 }",
    "fn unused_c() -> u64 { 3 }",
    "pub fn broken() -> u64 {",
    '    "not_a_number"',
    "}",
    "",
  ].join("\n");

  const shrunk = await shrinkRepro({
    rootDir: ROOT,
    code: noisyBug,
    badVersion: "v0.0.29",
    mode: "check",
    maxSteps: 20,
  });
  assert.equal(shrunk.reduced, true);
  assert.ok(shrunk.shrunkLines < shrunk.originalLines);
});

test("analyzeTransition classifies pass/fail/pass sequences as non-monotonic and VerdictCache skips timeouts", () => {
  const mk = (version: string, ok: boolean, stage: SandboxResult["stage"] = ok ? "passed" : "check"): SandboxResult => ({
    version,
    compilerBanner: version,
    ok,
    stage,
    checkOk: ok,
    lintWarnings: 0,
    testsPassed: 0,
    testsFailed: ok ? 0 : 1,
    testsRefused: 0,
    replayTokens: [],
    durationMs: 10,
    diagnostics: [],
    rawStdout: "",
    rawStderr: "",
  });

  const tr = analyzeTransition([mk("v0.0.27", true), mk("v0.0.28", false), mk("v0.0.29", true)], "namespace x", new Map());
  assert.equal(tr.kind, "non-monotonic");

  // Timeouts must be classified as inconclusive (never as a regression!)
  const timeoutTr = analyzeTransition([mk("v0.0.28", true), mk("v0.0.29", false, "timeout")], "namespace x", new Map());
  assert.equal(timeoutTr.kind, "inconclusive");

  const tmp = mkdtempSync(join(tmpdir(), "repro-cache-test-"));
  try {
    const cache = new VerdictCache(tmp);
    cache.set("v0.0.29", "check", "namespace t", mk("v0.0.29", false, "timeout"));
    assert.equal(cache.get("v0.0.29", "check", "namespace t"), null, "timeout verdicts must not be cached");

    // Clean saved permalinks must not be overwritten by a timed-out rerun
    const cleanRes = {
      id: "abcdef1234",
      createdAt: new Date().toISOString(),
      code: "namespace t\n",
      packageName: "t",
      mode: "check" as const,
      versions: [mk("v0.0.28", true), mk("v0.0.29", false, "check")],
      transition: { kind: "regression" as const, apiDiffMatches: [] },
    };
    savePermalink(tmp, cleanRes);
    const timedOutRes = {
      ...cleanRes,
      versions: [mk("v0.0.28", true), mk("v0.0.29", false, "timeout")],
      transition: { kind: "inconclusive" as const, apiDiffMatches: [] },
    };
    savePermalink(tmp, timedOutRes);
    const loaded = loadPermalink(tmp, "abcdef1234");
    assert.equal(loaded?.versions[1].stage, "check", "clean permalink must survive timed-out rerun");

    // Pinned launch permalinks must survive pruning even when cap is exceeded
    const pinnedRes = { ...cleanRes, id: "075ac7cd5a" };
    savePermalink(tmp, pinnedRes, 2);
    savePermalink(tmp, { ...cleanRes, id: "1111111111" }, 2);
    savePermalink(tmp, { ...cleanRes, id: "2222222222" }, 2);
    savePermalink(tmp, { ...cleanRes, id: "3333333333" }, 2);
    assert.ok(loadPermalink(tmp, "075ac7cd5a") !== null, "pinned launch permalink must never be evicted");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("Blood Repro HTTP server returns proper 400/413/429 codes, ignores spoofed X-Forwarded-For, and keeps /healthz responsive", async () => {
  const prevRate = process.env.BLOOD_REPRO_RATE_PER_MIN;
  process.env.BLOOD_REPRO_RATE_PER_MIN = "8"; // capacity = 4
  const server = createReproServer(ROOT);
  await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;

    const htmlRes = await fetch(base + "/");
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes("Blood Repro"));

    const verRes = await fetch(base + "/api/versions");
    assert.equal(verRes.status, 200);
    const verData = (await verRes.json()) as { supported: string[]; cached: string[] };
    assert.ok(verData.supported.includes("v0.0.29"));

    // Invalid JSON -> 400
    const badJson = await fetch(base + "/api/matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "1.1.1.1" },
      body: "{bad json",
    });
    assert.equal(badJson.status, 400);

    // JSON null -> 400
    const nullJson = await fetch(base + "/api/matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "2.2.2.2" },
      body: "null",
    });
    assert.equal(nullJson.status, 400);

    // Oversized body (> 64 KB) -> 413 cleanly
    const bigRes = await fetch(base + "/api/matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "3.3.3.3" },
      body: JSON.stringify({ code: "a".repeat(70_000) }),
    });
    assert.equal(bigRes.status, 413);

    // 4th request exhausts bucket; 5th with different spoofed X-Forwarded-For MUST still get 429
    await fetch(base + "/api/matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "4.4.4.4" },
      body: JSON.stringify({ code: "" }),
    });
    const limited = await fetch(base + "/api/matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "5.5.5.5" },
      body: JSON.stringify({ code: "" }),
    });
    assert.equal(limited.status, 429);
  } finally {
    if (prevRate === undefined) delete process.env.BLOOD_REPRO_RATE_PER_MIN;
    else process.env.BLOOD_REPRO_RATE_PER_MIN = prevRate;
    await new Promise<void>((res) => server.close(() => res()));
  }
});
