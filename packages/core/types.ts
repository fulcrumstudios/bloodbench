export type BenchmarkTier =
  | "T1-ownership-bytes"
  | "T2-typed-effects"
  | "T3-property-tape"
  | "T4-structured-concurrency"
  | "T5-error-contracts"
  | "T6-derive-json"
  | "T7-utf8-slicing"
  | "T8-collections-lru"
  | "T9-resilience-services"
  | "T10-recursive-enums"
  | "T11-parsers-csv"
  | "T12-sorting-semver"
  | "T13-graphs-topo"
  | "T14-intervals-property"
  | "T15-circuit-breaker"
  | "T16-zero-alloc-budget"
  | "T17-linear-resources"
  | "T18-wal-recovery"
  | "T19-cron-matcher"
  | "T20-path-canonical"
  | "T21-token-bucket"
  | "T22-mini-template"
  | "T23-json-patch"
  | "T24-multifile-bugfix"
  | "T25-ring-buffer"
  | "T26-multi-service-saga"
  | "T27-v28-to-v29-migration"
  | "T28-raft-log-replication"
  | "T29-bytecode-vm"
  | "T30-incremental-dag-engine";

export type PromptCondition = "no-skill" | "with-skill";
export type TargetLang = "blood" | "rust";

export interface TaskSpec {
  id: string;
  title: string;
  tier: BenchmarkTier;
  difficulty: "easy" | "medium" | "hard";
  description: string;
  solutionFile: {
    blood: string;
    rust: string;
  };
  prompt: {
    sharedSpec: string;
    bloodSignatureHint: string;
    rustSignatureHint: string;
  };
  bloodChecks: {
    engine: "vm" | "native";
    seeds?: string;
    maxTurns?: number;
    forbiddenImports?: string[];
    requiredPatterns?: string[];
  };
  tags: string[];
}

export type TrapCategory =
  | "rust_habit"
  | "ts_js_habit"
  | "python_habit"
  | "effect_error"
  | "ownership_error"
  | "syntax_or_type_error"
  | "capability_violation"
  | "logic_or_property_fail"
  | "timeout"
  | "none";

export interface CompilerDiagnostic {
  code?: string;
  severity?: string;
  message: string;
  file?: string;
  line?: number;
}

export interface SandboxResult {
  version: string;
  compilerBanner: string;
  ok: boolean;
  stage: "check" | "lint" | "test" | "passed" | "timeout";
  checkOk: boolean;
  lintWarnings: number;
  testsPassed: number;
  testsFailed: number;
  testsRefused: number;
  replayTokens: string[];
  durationMs: number;
  diagnostics: CompilerDiagnostic[];
  rawStdout: string;
  rawStderr: string;
}

export interface GradeResult {
  passed: boolean;
  stage: "check" | "lint" | "capability" | "test" | "passed" | "timeout";
  checkOk: boolean;
  lintWarnings: number;
  testsPassed: number;
  testsFailed: number;
  durationMs: number;
  trapCategories: TrapCategory[];
  diagnostics: CompilerDiagnostic[];
  rawStdout: string;
  rawStderr: string;
}

export interface TurnRecord {
  turn: number;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
  modelLatencyMs: number;
  extractedCode: string;
  grade: GradeResult;
}

export interface RunRecord {
  runId: string;
  timestamp: string;
  taskId: string;
  tier: BenchmarkTier;
  lang: TargetLang;
  compilerVersion: string;
  skillSha256?: string;
  condition: PromptCondition;
  modelId: string;
  provider: string;
  maxTurns: number;
  passed: boolean;
  solvedAtTurn: number | null;
  totalTokens: number;
  totalCostUsd: number;
  totalModelMs: number;
  totalGradeMs: number;
  finalTraps: TrapCategory[];
  turns: TurnRecord[];
}

export interface ReproMatrixResult {
  id: string;
  createdAt: string;
  code: string;
  packageName: string;
  mode: "check" | "test";
  versions: SandboxResult[];
  transition: {
    kind: "all-pass" | "all-fail" | "regression" | "fixed" | "non-monotonic" | "inconclusive";
    firstPassing?: string;
    firstFailing?: string;
    lastPassingBeforeFail?: string;
    boundaryVersion?: string;
    apiDiffMatches: string[];
  };
}
