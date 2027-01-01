import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
    headline = `**Regression detected:** passes on \`${t.lastPassingBeforeFail}\`, fails starting on \`${t.firstFailing}\`.`;
  } else if (t.kind === "fixed") {
    headline = `**Behavior change / fix:** fails on \`${t.firstFailing}\`, passes starting on \`${t.firstPassing}\`.`;
  } else if (t.kind === "all-fail") {
    headline = `**Reproduces across all tested versions** (\`${result.versions[0]?.version}\`.. \`${result.versions[result.versions.length - 1]?.version}\`).`;
  } else if (t.kind === "all-pass") {
    headline = `**Passes across all tested versions.**`;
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

export function savePermalink(rootDir: string, result: ReproMatrixResult): string {
  const dir = join(rootDir, ".repro-store");
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, `${result.id}.json`);
  writeFileSync(filePath, JSON.stringify(result, null, 2), "utf8");
  return result.id;
}

export function loadPermalink(rootDir: string, id: string): ReproMatrixResult | null {
  if (!/^[a-f0-9]{6,32}$/.test(id)) return null;
  const filePath = join(rootDir, ".repro-store", `${id}.json`);
  if (!existsSync(filePath)) return null;
  return JSON.parse(readFileSync(filePath, "utf8")) as ReproMatrixResult;
}
