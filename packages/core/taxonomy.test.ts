import test from "node:test";
import assert from "node:assert/strict";
import { classifyTraps, extractDiagnosticsFromOutput } from "./taxonomy.ts";
import { compareSemver } from "./toolchain.ts";

test("classifies Rust and JS/TS muscle-memory traps in Blood source", () => {
  const rustMistake = `namespace t\npub fn f(x: usize) -> str {\n  let mut s = String::new()\n  s.push_str("a")\n  s\n}\n`;
  assert.ok(classifyTraps(rustMistake, [], "check", "error").includes("rust_habit"));

  const tsMistake = `/* comment */\nasync fn run() {\n  try { x } catch (e) {}\n}\n`;
  assert.ok(classifyTraps(tsMistake, [], "check", "syntax error").includes("ts_js_habit"));

  // Blood's `let mut` syntax diagnostic mentions "removed" and "borrowed" — must NOT double-count as ownership_error
  const letMutDiag = [
    {
      code: "old_syntax",
      severity: "error",
      message: "`let mut` was removed; bindings are mutable until borrowed or aliased",
    },
  ];
  const letMutTraps = classifyTraps("let mut x = 1", letMutDiag, "check", letMutDiag[0].message);
  assert.ok(letMutTraps.includes("rust_habit"));
  assert.ok(!letMutTraps.includes("ownership_error"), "let mut syntax message must not trigger ownership_error");

  // Genuine ownership diagnostic code must still classify as ownership_error
  const realOwn = classifyTraps(
    "pub fn f() {}",
    [{ code: "view_escapes", severity: "error", message: "borrowed view escapes" }],
    "check",
    "rejected view_escapes",
  );
  assert.ok(realOwn.includes("ownership_error"));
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
