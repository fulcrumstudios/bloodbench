import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ReproMatrixResult } from "../core/types.ts";

export function formatGitHubIssueMarkdown(result: ReproMatrixResult, permalinkUrl?: string): string {
  const rows = result.versions
    .map((v) => {
      const status = v.ok ? "PASS" : `FAIL (\`${v.stage}\`)`;
      const summary = v.ok
        ? v.testsPassed > 0
          ? `${v.testsPassed} test(s) passed`
          : "check ok"
        : (v.diagnostics[0]?.message ?? v.rawStderr.trim().split(/\r?\n/)[0] ?? "failed")
            .replace(/\|/g, "\\|")
            .slice(0, 100);
      return `| \`${v.version}\` | ${status} | \`${v.compilerBanner}\` | ${v.durationMs}ms | ${summary} |`;
    })
    .join("\n");

  const t = result.transition;
  let headline = "";
  if (t.kind === "regression") {
    const label = t.apiDiffMatches.length > 0 ? "Breaking API change detected" : "Regression detected";
    headline = `**${label}:** passes on \`${t.lastPassingBeforeFail}\`, fails starting on \`${t.firstFailing}\`.`;
  } else if (t.kind === "fixed") {
    headline = `**Behavior change / fix:** fails on \`${t.firstFailing}\`, passes starting on \`${t.firstPassing}\`.`;
  } else if (t.kind === "all-fail") {
    headline = `**Reproduces across all tested versions** (\`${result.versions[0]?.version}\`.. \`${result.versions[result.versions.length - 1]?.version}\`).`;
  } else if (t.kind === "all-pass") {
    headline = `**Passes across all tested versions.**`;
  } else if (t.kind === "inconclusive") {
    headline = `**Inconclusive (sandbox timeout on one or more versions)** — try selecting fewer releases.`;
  } else {
    headline = `**Non-monotonic results across versions.**`;
  }

  const allTokens = [...new Set(result.versions.flatMap((v) => v.replayTokens))];
  const tokenSection =
    allTokens.length > 0
      ? `\n### Replay Token\n\`\`\`sh\nblood test --replay ${allTokens[0]}\n\`\`\`\n`
      : "";

  const diffSection =
    t.apiDiffMatches.length > 0
      ? `\n### Related \`api-diff.txt\` Entries (\`${t.boundaryVersion ?? result.versions[result.versions.length - 1]?.version}\`)\n\`\`\`text\n${t.apiDiffMatches.join("\n")}\n\`\`\`\n`
      : "";

  const linkLine = permalinkUrl ? `\n**Blood Repro Permalink:** ${permalinkUrl}\n` : "";

  return [
    `### Summary`,
    headline,
    linkLine.trim(),
    `\n### Minimal Reproduction (\`${result.mode}\`)`,
    "```blood",
    result.code.trim(),
    "```",
    `\n### Version Matrix`,
    `| Version | Result | Compiler | Time | Diagnostic |`,
    `|---|---|---|---|---|`,
    rows,
    tokenSection.trim(),
    diffSection.trim(),
    `\n*Generated with Blood Repro (https://github.com/fulcrumstudios/bloodbench).*`,
  ]
    .filter((s) => s.length > 0)
    .join("\n");
}

const DEFAULT_MAX_STORED_PERMALINKS = 25_000;
const BUILTIN_PINNED_PERMALINKS = new Set([
  "075ac7cd5a", // Launch example: std.os.from_raw v0.0.27..v0.0.30
  "1a1708d908", // anomalyco/blood#13174 v0.0.27..v0.0.30
  "fe6e5cb38d", // anomalyco/blood#13175 v0.0.27..v0.0.30
]);

export function getPinnedPermalinkIds(): Set<string> {
  const pinned = new Set(BUILTIN_PINNED_PERMALINKS);
  const envVal = process.env.BLOOD_REPRO_PINNED_IDS ?? "";
  for (const part of envVal.split(",")) {
    const id = part.trim();
    if (/^[a-f0-9]{6,32}$/.test(id)) pinned.add(id);
  }
  return pinned;
}

export function savePermalink(rootDir: string, result: ReproMatrixResult, maxFiles?: number): string {
  const dir = join(rootDir, ".repro-store");
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, `${result.id}.json`);
  const hasTimeout = result.versions.some((v) => v.stage === "timeout");

  // Never overwrite an existing clean permalink with a timed-out rerun
  if (hasTimeout && existsSync(filePath)) {
    try {
      const prev = JSON.parse(readFileSync(filePath, "utf8")) as ReproMatrixResult;
      if (!prev.versions.some((v) => v.stage === "timeout")) {
        return result.id;
      }
    } catch {
      // proceed to overwrite malformed file
    }
  }

  writeFileSync(filePath, JSON.stringify(result, null, 2), "utf8");
  const cap = maxFiles ?? Number(process.env.BLOOD_REPRO_MAX_PERMALINKS ?? DEFAULT_MAX_STORED_PERMALINKS);
  pruneJsonDir(dir, cap, getPinnedPermalinkIds());
  return result.id;
}

function pruneJsonDir(dir: string, maxFiles: number, pinnedIds: Set<string>): void {
  try {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const p = join(dir, f);
        const id = f.slice(0, -5);
        return { p, id, pinned: pinnedIds.has(id), mtimeMs: statSync(p).mtimeMs };
      });
    const evictable = files.filter((f) => !f.pinned);
    const allowedEvictable = Math.max(0, maxFiles - (files.length - evictable.length));
    if (evictable.length <= allowedEvictable) return;
    evictable.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const old of evictable.slice(0, evictable.length - allowedEvictable)) {
      try {
        unlinkSync(old.p);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

export function loadPermalink(rootDir: string, id: string): ReproMatrixResult | null {
  if (!/^[a-f0-9]{6,32}$/.test(id)) return null;
  const filePath = join(rootDir, ".repro-store", `${id}.json`);
  if (!existsSync(filePath)) return null;
  // Refresh mtime on read (LRU) so active links resist pruning
  try {
    const now = new Date();
    utimesSync(filePath, now, now);
  } catch {
    // ignore read-only fs errors
  }
  return JSON.parse(readFileSync(filePath, "utf8")) as ReproMatrixResult;
}
