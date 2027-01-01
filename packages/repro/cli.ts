import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getSupportedReleases, listCachedToolchains } from "../core/toolchain.ts";
import { runVersionMatrix } from "./bisect.ts";
import { formatGitHubIssueMarkdown, savePermalink } from "./issue.ts";
import { shrinkRepro } from "./reducer.ts";
import { createReproServer } from "./server.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function parseArgs(argv: string[]): { cmd: string; flags: Record<string, string> } {
  const [cmd = "help", ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const cur = rest[i];
    if (cur.startsWith("--")) {
      const eq = cur.indexOf("=");
      if (eq !== -1) {
        flags[cur.slice(2, eq)] = cur.slice(eq + 1);
      } else {
        const next = rest[i + 1];
        if (next && !next.startsWith("--")) {
          flags[cur.slice(2)] = next;
          i++;
        } else {
          flags[cur.slice(2)] = "true";
        }
      }
    }
  }
  return { cmd, flags };
}

async function main(): Promise<void> {
  const { cmd, flags } = parseArgs(process.argv.slice(2));

  if (cmd === "versions") {
    console.log("Cached toolchains:   ", listCachedToolchains(ROOT).join(", ") || "(none)");
    console.log("Supported releases:  ", getSupportedReleases().join(", "));
    return;
  }

  if (cmd === "matrix" || cmd === "issue") {
    const file = flags.file;
    if (!file) throw new Error("Missing --file <path.blood>");
    const code = readFileSync(file, "utf8");
    const versions = flags.versions
      ? flags.versions.split(",").map((s) => s.trim()).filter(Boolean)
      : listCachedToolchains(ROOT);
    if (versions.length === 0) throw new Error("No cached versions found. Pass --versions v0.0.28,v0.0.29");
    const mode = flags.mode === "check" || flags.mode === "test" ? flags.mode : undefined;
    const res = await runVersionMatrix({ rootDir: ROOT, code, versions, mode });
    savePermalink(ROOT, res);

    if (cmd === "issue") {
      console.log(formatGitHubIssueMarkdown(res));
      return;
    }

    console.log(`Blood Repro Matrix [${res.id}] (${res.mode}) — transition: ${res.transition.kind}`);
    for (const v of res.versions) {
      const msg = v.ok ? `PASS (${v.testsPassed}t)` : `FAIL@${v.stage}: ${v.diagnostics[0]?.message ?? ""}`;
      console.log(`  ${v.version.padEnd(8)} | ${v.durationMs.toString().padStart(5)}ms | ${msg}`);
    }
    if (res.transition.apiDiffMatches.length > 0) {
      console.log("\nMatching api-diff.txt entries:");
      for (const line of res.transition.apiDiffMatches) console.log(`  ${line}`);
    }
    return;
  }

  if (cmd === "shrink") {
    const file = flags.file;
    const bad = flags.bad;
    if (!file || !bad) throw new Error("Missing --file <path.blood> --bad <v0.0.xx> [--good <v0.0.yy>]");
    const code = readFileSync(file, "utf8");
    const res = await shrinkRepro({ rootDir: ROOT, code, badVersion: bad, goodVersion: flags.good });
    console.log(`Shrunk ${res.originalLines} -> ${res.shrunkLines} lines in ${res.stepsTried} steps (${res.targetErrorSignature})`);
    console.log("---");
    console.log(res.code);
    return;
  }

  if (cmd === "serve") {
    const port = Number(flags.port ?? "4317");
    const host = flags.host ?? "127.0.0.1";
    const srv = createReproServer(ROOT);
    srv.listen(port, host, () => {
      console.log(`Blood Repro workbench listening on http://${host}:${port}`);
    });
    return;
  }

  console.log(
    [
      "Blood Repro CLI",
      "  node packages/repro/cli.ts versions",
      "  node packages/repro/cli.ts matrix --file repro.blood [--versions v0.0.28,v0.0.29] [--mode check|test]",
      "  node packages/repro/cli.ts issue  --file repro.blood [--versions v0.0.28,v0.0.29]",
      "  node packages/repro/cli.ts shrink --file repro.blood --bad v0.0.29 [--good v0.0.28]",
      "  node packages/repro/cli.ts serve  [--port 4317]",
    ].join("\n"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
