import { ensureToolchain } from "../core/toolchain.ts";
import { runInBloodSandbox } from "../core/sandbox.ts";
import { normalizeSnippetToPackage } from "./bisect.ts";

export interface ShrinkOptions {
  rootDir: string;
  code: string;
  badVersion: string;
  goodVersion?: string;
  mode?: "check" | "test";
  maxSteps?: number;
}

export interface ShrinkResult {
  originalLines: number;
  shrunkLines: number;
  stepsTried: number;
  reduced: boolean;
  code: string;
  targetErrorSignature: string;
}

function errorSignature(stage: string, diags: Array<{ code?: string; message: string }>): string {
  if (diags.length === 0) return stage;
  const first = diags[0];
  return `${stage}:${first.code ?? first.message.slice(0, 80)}`;
}

/**
 * Delta-debugging (ddmin-inspired) line reducer:
 * Shrinks a Blood snippet while preserving EITHER:
 *  - the exact compiler/test failure signature on badVersion, OR
 *  - a two-version disagreement (passes on goodVersion AND fails on badVersion).
 */
export async function shrinkRepro(opts: ShrinkOptions): Promise<ShrinkResult> {
  const mode = opts.mode ?? (/\btest\s+"/.test(opts.code) ? "test" : "check");
  const maxSteps = opts.maxSteps ?? 40;
  const badTc = await ensureToolchain(opts.rootDir, opts.badVersion);
  const goodTc = opts.goodVersion ? await ensureToolchain(opts.rootDir, opts.goodVersion) : undefined;

  const evalCandidate = (candidate: string) => {
    const { files } = normalizeSnippetToPackage(candidate);
    const badRes = runInBloodSandbox({ toolchain: badTc, files, mode, engine: "vm", timeoutMs: 30_000 });
    const goodRes = goodTc
      ? runInBloodSandbox({ toolchain: goodTc, files, mode, engine: "vm", timeoutMs: 30_000 })
      : undefined;
    return { badRes, goodRes };
  };

  const baseline = evalCandidate(opts.code);
  const origLines = opts.code.replace(/\r\n/g, "\n").split("\n");
  if (baseline.badRes.ok) {
    return {
      originalLines: origLines.length,
      shrunkLines: origLines.length,
      stepsTried: 1,
      reduced: false,
      code: opts.code,
      targetErrorSignature: "none (baseline passed)",
    };
  }
  if (goodTc && baseline.goodRes && !baseline.goodRes.ok) {
    return {
      originalLines: origLines.length,
      shrunkLines: origLines.length,
      stepsTried: 1,
      reduced: false,
      code: opts.code,
      targetErrorSignature: "none (goodVersion also failed)",
    };
  }

  const targetSig = errorSignature(baseline.badRes.stage, baseline.badRes.diagnostics);
  let bestLines = [...origLines];
  let stepsTried = 1;

  const stillReproduces = (lines: string[]): boolean => {
    if (stepsTried >= maxSteps) return false;
    const candidate = lines.join("\n").trim();
    if (!candidate) return false;
    stepsTried++;
    const { badRes, goodRes } = evalCandidate(candidate + "\n");
    if (badRes.ok) return false;
    if (goodTc && goodRes && !goodRes.ok) return false;
    return errorSignature(badRes.stage, badRes.diagnostics) === targetSig;
  };

  // Pass 1: Remove blank & comment-only lines immediately
  const noComments = bestLines.filter((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith("//");
  });
  if (noComments.length < bestLines.length && stillReproduces(noComments)) {
    bestLines = noComments;
  }

  // Pass 2: ddmin chunk deletion, refining granularity from chunks down to single lines
  let n = 2;
  while (bestLines.length >= 2 && stepsTried < maxSteps) {
    const chunkSize = Math.max(1, Math.floor(bestLines.length / n));
    let madeProgress = false;

    for (let i = 0; i < bestLines.length && stepsTried < maxSteps; i += chunkSize) {
      // Never delete the namespace line if present at line 0
      const startIdx = i === 0 && /^\s*namespace\s+/.test(bestLines[0]) ? 1 : i;
      const endIdx = Math.min(bestLines.length, i + chunkSize);
      if (startIdx >= endIdx) continue;

      const candidate = [...bestLines.slice(0, startIdx), ...bestLines.slice(endIdx)];
      if (stillReproduces(candidate)) {
        bestLines = candidate;
        n = Math.max(2, n - 1);
        madeProgress = true;
        break;
      }
    }

    if (!madeProgress) {
      if (n >= bestLines.length) break;
      n = Math.min(bestLines.length, n * 2);
    }
  }

  const finalCode = bestLines.join("\n").trim() + "\n";
  return {
    originalLines: origLines.length,
    shrunkLines: bestLines.length,
    stepsTried,
    reduced: bestLines.length < origLines.length,
    code: finalCode,
    targetErrorSignature: targetSig,
  };
}
