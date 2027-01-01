import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

export interface ToolchainHandle {
  version: string;
  dir: string;
  bloodBin: string;
  banner: string;
  skillPath?: string;
  skillSha256?: string;
  apiDiffPath?: string;
}

export const KNOWN_WINDOWS_RELEASES = [
  "v0.0.21",
  "v0.0.22",
  "v0.0.23",
  "v0.0.24",
  "v0.0.25",
  "v0.0.26",
  "v0.0.27",
  "v0.0.28",
  "v0.0.29",
  "v0.0.30",
] as const;

export const KNOWN_UNIX_RELEASES = ["v0.0.19", "v0.0.20", ...KNOWN_WINDOWS_RELEASES] as const;

export function getSupportedReleases(): string[] {
  return process.platform === "win32" ? [...KNOWN_WINDOWS_RELEASES] : [...KNOWN_UNIX_RELEASES];
}

export function listCachedToolchains(rootDir: string): string[] {
  const tcRoot = resolve(rootDir, ".toolchains");
  if (!existsSync(tcRoot)) return [];
  return readdirSync(tcRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^v\d+\.\d+\.\d+$/.test(d.name) && findBloodBinary(join(tcRoot, d.name)) !== null)
    .map((d) => d.name)
    .sort(compareSemver);
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map(Number);
  const pb = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function getHostAssetName(version: string): string {
  const clean = version.replace(/^v/, "");
  const plat = process.platform;
  const arch = process.arch;
  if (plat === "win32" && arch === "x64") return `blood-${clean}-windows-x86_64.zip`;
  if (plat === "darwin" && arch === "arm64") return `blood-${clean}-macos-arm64.tar.gz`;
  if (plat === "linux" && arch === "x64") return `blood-${clean}-linux-x86_64.tar.gz`;
  if (plat === "linux" && arch === "arm64") return `blood-${clean}-linux-arm64.tar.gz`;
  throw new Error(`Unsupported host platform for Blood release binaries: ${plat}/${arch}`);
}

export function findBloodBinary(dir: string): string | null {
  const target = process.platform === "win32" ? "blood.exe" : "blood";
  const direct = join(dir, target);
  if (existsSync(direct)) return direct;
  if (!existsSync(dir)) return null;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const nested = findBloodBinary(join(dir, entry.name));
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Resolves (and if missing, downloads + SHA-256 verifies) a pinned Blood compiler version
 * plus its matching SKILL.md and official api-diff.txt.
 * Shared directly by BloodBench AND Blood Repro.
 */
export async function ensureToolchain(rootDir: string, version: string): Promise<ToolchainHandle> {
  const tag = version.startsWith("v") ? version : `v${version}`;
  const tcDir = resolve(rootDir, ".toolchains", tag);
  const tmpDir = resolve(rootDir, ".toolchains", "tmp");
  mkdirSync(tcDir, { recursive: true });
  mkdirSync(tmpDir, { recursive: true });

  let bloodBin = findBloodBinary(tcDir);
  if (!bloodBin) {
    const asset = getHostAssetName(tag);
    const baseUrl = `https://github.com/anomalyco/blood/releases/download/${tag}`;

    const sumsRes = await fetch(`${baseUrl}/SHA256SUMS.txt`);
    if (!sumsRes.ok) throw new Error(`Failed to fetch SHA256SUMS.txt for ${tag}: ${sumsRes.status}`);
    const sumsText = await sumsRes.text();
    const expectedLine = sumsText.split(/\r?\n/).find((l) => l.trim().endsWith(asset));
    if (!expectedLine) throw new Error(`Asset ${asset} not listed in ${tag}/SHA256SUMS.txt`);
    const expectedSha = expectedLine.trim().split(/\s+/)[0].toLowerCase();

    const archiveRes = await fetch(`${baseUrl}/${asset}`);
    if (!archiveRes.ok) throw new Error(`Failed to download ${asset}: ${archiveRes.status}`);
    const buf = Buffer.from(await archiveRes.arrayBuffer());
    const actualSha = createHash("sha256").update(buf).digest("hex").toLowerCase();
    if (actualSha !== expectedSha) {
      throw new Error(`SHA-256 mismatch for ${asset}: expected ${expectedSha}, got ${actualSha}`);
    }

    const archivePath = join(tmpDir, asset);
    writeFileSync(archivePath, buf);

    if (asset.endsWith(".zip")) {
      execFileSync("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -Path '${archivePath}' -DestinationPath '${tcDir}' -Force`,
      ]);
    } else {
      execFileSync("tar", ["-xzf", archivePath, "-C", tcDir]);
    }

    bloodBin = findBloodBinary(tcDir);
    if (!bloodBin) throw new Error(`Extracted ${asset} but could not find blood binary in ${tcDir}`);
  }

  const skillPath = join(tcDir, "SKILL.md");
  let skillSha256: string | undefined;
  if (!existsSync(skillPath)) {
    const res = await fetch(`https://raw.githubusercontent.com/anomalyco/blood/${tag}/skills/blood/SKILL.md`);
    if (res.ok) writeFileSync(skillPath, await res.text(), "utf8");
  }
  if (existsSync(skillPath)) {
    skillSha256 = createHash("sha256").update(readFileSync(skillPath, "utf8")).digest("hex");
  }

  const apiDiffPath = join(tcDir, "api-diff.txt");
  if (!existsSync(apiDiffPath)) {
    const res = await fetch(`https://github.com/anomalyco/blood/releases/download/${tag}/api-diff.txt`);
    if (res.ok) writeFileSync(apiDiffPath, await res.text(), "utf8");
  }

  const verOut = spawnSync(bloodBin, ["--version"], { encoding: "utf8", timeout: 10_000 });
  const banner = (verOut.stdout || verOut.stderr || tag).trim().split(/\r?\n/)[0];

  return {
    version: tag,
    dir: tcDir,
    bloodBin,
    banner,
    skillPath: existsSync(skillPath) ? skillPath : undefined,
    skillSha256,
    apiDiffPath: existsSync(apiDiffPath) ? apiDiffPath : undefined,
  };
}

/**
 * Searches a release's official api-diff.txt for symbols mentioned in compiler errors or user code.
 */
export function matchApiDiffLines(apiDiffPath: string | undefined, code: string, diagnosticsText: string): string[] {
  if (!apiDiffPath || !existsSync(apiDiffPath)) return [];
  const raw = readFileSync(apiDiffPath, "utf8");
  const tokenWeights = new Map<string, number>();

  const addToken = (tok: string, weight: number) => {
    if (tok.length < 3) return;
    tokenWeights.set(tok, Math.max(tokenWeights.get(tok) ?? 0, weight));
  };

  for (const m of diagnosticsText.matchAll(/\b(?:std|pkg)\.[a-zA-Z0-9_.]+\b/g)) {
    addToken(m[0], 10 + m[0].length);
  }
  for (const m of diagnosticsText.matchAll(/`([a-zA-Z0-9_.@]+)`/g)) {
    addToken(m[1], 8 + m[1].length);
  }
  for (const m of code.matchAll(/\b(?:std|pkg)\.[a-zA-Z0-9_.]+\b/g)) {
    // Prefer calls/functions over bare type annotations
    const isCall = code.slice(m.index! + m[0].length).trimStart().startsWith("(");
    addToken(m[0], (isCall ? 12 : 2) + m[0].length);
  }
  for (const m of code.matchAll(/@[a-zA-Z_][a-zA-Z0-9_]*/g)) {
    addToken(m[0], 6 + m[0].length);
  }
  if (tokenWeights.size === 0) return [];

  const scored: Array<{ score: number; declaredMatch: boolean; line: string }> = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    let score = 0;
    let declaredMatch = false;
    for (const [tok, w] of tokenWeights) {
      if (trimmed.includes(tok)) {
        // Extra boost if the symbol is the declared item name right after "- fn " / "+ fn "
        const isDeclared = new RegExp(`^[+-]\\s+(?:fn|struct|enum|const|layer|service|type)\\s+${tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[(\\s<:,{])`).test(trimmed);
        if (isDeclared) declaredMatch = true;
        score += isDeclared ? w * 5 : w;
      }
    }
    if (score > 0) scored.push({ score, declaredMatch, line: trimmed });
  }

  // Prefer exact declared-symbol hits over incidental effect/service mentions in unrelated functions
  const directHits = scored.filter((s) => s.declaredMatch);
  const pool = directHits.length > 0 ? directHits : scored;
  pool.sort((a, b) => b.score - a.score);
  return pool.slice(0, 12).map((s) => s.line);
}
