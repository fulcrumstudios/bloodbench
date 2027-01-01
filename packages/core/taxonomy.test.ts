import test from "node:test";
import assert from "node:assert/strict";
import { classifyTraps, extractDiagnosticsFromOutput } from "./taxonomy.ts";
import { compareSemver } from "./toolchain.ts";

test("classifies Rust and JS/TS muscle-memory traps in Blood source", () => {
  const rustMistake = `namespace t\npub fn f(x: usize) -> str {\n  let mut s = String::new()\n  s.push_str("a")\n  s\n}\n`;
  assert.ok(classifyTraps(rustMistake, [], "check", "error").includes("rust_habit"));

  const tsMistake = `/* comment */\nasync fn run() {\n  try { x } catch (e) {}\n}\n`;
  assert.ok(classifyTraps(tsMistake, [], "check", "syntax error").includes("ts_js_habit"));
});

test("extracts diagnostics from Blood JSON observation and refusal payloads", () => {
  const sample = JSON.stringify({
    ok: false,
    refusals: [{ name: "t.foo", why: "host effects require native execution" }],
    choices: [{ path: "solution_tests.blood", observation: { stop: "Trap", detail: "assertion_failed: 0 < 1" } }],
  });
  const diags = extractDiagnosticsFromOutput(sample, "");
  assert.equal(diags.length, 2);
  assert.equal(diags[0].code, "refusal");
  assert.equal(diags[1].message, "assertion_failed: 0 < 1");
});

test("compares Blood semver tags cleanly", () => {
  const sorted = ["v0.0.29", "v0.0.9", "v0.0.21", "v0.0.28"].sort(compareSemver);
  assert.deepEqual(sorted, ["v0.0.9", "v0.0.21", "v0.0.28", "v0.0.29"]);
});
