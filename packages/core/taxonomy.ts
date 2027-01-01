import type { CompilerDiagnostic, TrapCategory } from "./types.ts";

interface PatternRule {
  category: TrapCategory;
  pattern: RegExp;
}

const SOURCE_TRAP_RULES: PatternRule[] = [
  { category: "rust_habit", pattern: /\blet\s+mut\b/ },
  { category: "rust_habit", pattern: /<'[a-z_]+/ },
  { category: "rust_habit", pattern: /\.unwrap\(\)/ },
  { category: "rust_habit", pattern: /\.push_str\(/ },
  { category: "rust_habit", pattern: /\b(?:String|Vec|Option|Result|std)::/ },
  { category: "rust_habit", pattern: /\busize\b|\bisize\b/ },
  { category: "rust_habit", pattern: /\|\s*[a-zA-Z_][a-zA-Z0-9_]*\s*\|/ },
  { category: "ts_js_habit", pattern: /\basync\s+fn\b/ },
  { category: "ts_js_habit", pattern: /\bcatch\s*\(/ },
  { category: "ts_js_habit", pattern: /\/\*/ },
  { category: "ts_js_habit", pattern: /===/ },
  { category: "ts_js_habit", pattern: /\.startsWith\(|\.endsWith\(/ },
  { category: "python_habit", pattern: /\*\*/ },
  { category: "python_habit", pattern: /\belif\b/ },
];

const OWNERSHIP_DIAG_CODE =
  /^(?:view_escapes|use_uninit|use_after_move|linear_|not_mutable|borrow_|mut_alias|move_error|cannot_move|already_moved|double_mut|mut_borrow)/i;
const OWNERSHIP_DIAG_MSG =
  /\b(?:view_escapes|UseUninit|use after move|already moved|cannot move|linear type|linear value|not consumed|mutably borrowed|mutable alias|aliasing violation)\b/i;

const DIAGNOSTIC_TRAP_RULES: PatternRule[] = [
  { category: "effect_error", pattern: /\bneeds\b|\bfails\b|\bprovide\b|unhandled_failure|undeclared_failure|service_wiring|capability|unreachable_catch_arm/i },
  { category: "rust_habit", pattern: /let mut|lifetime|::|unwrap|old_syntax/i },
];

export function classifyTraps(
  source: string,
  diagnostics: CompilerDiagnostic[],
  stage: string,
  rawOutput: string,
): TrapCategory[] {
  if (stage === "passed") return ["none"];
  if (stage === "timeout") return ["timeout"];
  if (stage === "capability") return ["capability_violation"];
  if (stage === "test") return ["logic_or_property_fail"];

  const found = new Set<TrapCategory>();
  for (const rule of SOURCE_TRAP_RULES) {
    if (rule.pattern.test(source)) found.add(rule.category);
  }
  const diagText = diagnostics.map((d) => `${d.code ?? ""} ${d.message}`).join("\n") + "\n" + rawOutput;
  for (const rule of DIAGNOSTIC_TRAP_RULES) {
    if (rule.pattern.test(diagText)) found.add(rule.category);
  }
  // Classify ownership errors from diagnostic codes or explicit ownership messages,
  // avoiding Blood's `let mut` syntax-removal text ("was removed ... until borrowed").
  const hasOwnershipCode = diagnostics.some((d) => d.code && OWNERSHIP_DIAG_CODE.test(d.code));
  const sanitizedDiagText = diagText.replace(/[^\r\n]*(?:let\s+mut|was removed|old_syntax)[^\r\n]*/gi, "");
  if (hasOwnershipCode || OWNERSHIP_DIAG_MSG.test(sanitizedDiagText)) {
    found.add("ownership_error");
  }
  if (found.size === 0) found.add("syntax_or_type_error");
  return [...found];
}

export function extractDiagnosticsFromOutput(stdout: string, stderr: string): CompilerDiagnostic[] {
  const diags: CompilerDiagnostic[] = [];
  const combined = `${stdout}\n${stderr}`.trim();
  if (!combined) return diags;

  for (const line of combined.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) continue;
    try {
      collectJsonDiagnostics(JSON.parse(trimmed) as unknown, diags);
    } catch {
      // ignore
    }
  }

  if (diags.length === 0) {
    try {
      collectJsonDiagnostics(JSON.parse(combined) as unknown, diags);
    } catch {
      const lines = combined
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && /error|fail|trap|assert|expected|refusal/i.test(l))
        .slice(0, 12);
      for (const l of lines) diags.push({ severity: "error", message: l });
    }
  }
  return diags;
}

function collectJsonDiagnostics(node: unknown, out: CompilerDiagnostic[]): void {
  if (!node) return;
  if (typeof node === "string") {
    const trimmed = node.trim();
    if (!trimmed) return;
    const codeMatch = trimmed.match(/rejected\s+([a-zA-Z0-9_]+)/);
    const locMatch = trimmed.match(/([^\s:(]+\.blood):(\d+):/);
    out.push({
      code: codeMatch ? codeMatch[1] : undefined,
      severity: "error",
      message: trimmed,
      file: locMatch ? locMatch[1] : undefined,
      line: locMatch ? Number(locMatch[2]) : undefined,
    });
    return;
  }
  if (typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonDiagnostics(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.message === "string" && obj.message.length > 0) {
    out.push({
      code: typeof obj.code === "string" ? obj.code : typeof obj.error === "string" ? obj.error : undefined,
      severity: typeof obj.severity === "string" ? obj.severity : typeof obj.level === "string" ? obj.level : "error",
      message: obj.message,
      file: typeof obj.file === "string" ? obj.file : typeof obj.path === "string" ? obj.path : undefined,
      line: typeof obj.line === "number" ? obj.line : undefined,
    });
  }
  if (typeof obj.why === "string" && obj.why.length > 0) {
    out.push({ severity: "error", code: "refusal", message: obj.why, file: typeof obj.name === "string" ? obj.name : undefined });
  }
  if (obj.observation && typeof obj.observation === "object") {
    const obs = obj.observation as Record<string, unknown>;
    if (typeof obs.detail === "string" && obs.detail.length > 0) {
      out.push({
        severity: "error",
        code: typeof obs.stop === "string" ? obs.stop : "test_failure",
        message: obs.detail,
        file: typeof obj.path === "string" ? obj.path : undefined,
      });
    }
  }
  for (const key of ["diagnostics", "errors", "failures", "refusals", "choices", "items"]) {
    if (key in obj) collectJsonDiagnostics(obj[key], out);
  }
}
