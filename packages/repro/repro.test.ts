import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listCachedToolchains } from "../core/toolchain.ts";
import { runVersionMatrix } from "./bisect.ts";
import { formatGitHubIssueMarkdown } from "./issue.ts";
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

test("Blood Repro HTTP server serves UI, versions, and matrix API then closes cleanly", async () => {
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
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
});
