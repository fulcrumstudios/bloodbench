import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GradeResult, PromptCondition, TargetLang, TaskSpec } from "../core/types.ts";

export interface ModelResponse {
  rawText: string;
  extractedCode: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
}

export interface ModelAdapter {
  provider: string;
  modelId: string;
  complete(prompt: string): Promise<ModelResponse>;
}

export function buildInitialPrompt(opts: {
  spec: TaskSpec;
  lang: TargetLang;
  condition: PromptCondition;
  skillContent?: string;
}): string {
  const { spec, lang, condition, skillContent } = opts;
  const parts: string[] = [];

  if (lang === "blood" && condition === "with-skill" && skillContent) {
    parts.push("# Reference: Blood Language Skill (Pinned to Target Compiler Version)\n");
    parts.push(skillContent.trim());
    parts.push("\n---\n");
  }

  parts.push(`# Task: ${spec.title} (${spec.id})`);
  parts.push(`Target language: **${lang === "blood" ? "Blood" : "Rust"}**`);
  parts.push(`Target file: \`${spec.solutionFile[lang]}\`\n`);
  parts.push("## Specification");
  parts.push(spec.prompt.sharedSpec.trim());
  parts.push("\n## Required Signatures & Exports");
  parts.push(lang === "blood" ? spec.prompt.bloodSignatureHint.trim() : spec.prompt.rustSignatureHint.trim());
  parts.push(
    `\n## Output Rules\nDo NOT run shell commands, do NOT inspect local files, and do NOT invoke tools. Answer purely from this prompt.\nReturn ONLY the complete contents of \`${spec.solutionFile[lang]}\` inside a single fenced code block (\`\`\`${lang === "blood" ? "blood" : "rust"}\n...\n\`\`\`). Do not include tests or explanations outside the code block.`,
  );

  return parts.join("\n");
}

export function buildRepairPrompt(opts: {
  basePrompt: string;
  previousCode: string;
  grade: GradeResult;
  lang: TargetLang;
  turn: number;
}): string {
  const diagLines =
    opts.grade.diagnostics.length > 0
      ? opts.grade.diagnostics
          .slice(0, 15)
          .map((d) => `- [${d.code ?? d.severity ?? "error"}]${d.line ? ` line ${d.line}:` : ""} ${d.message}`)
          .join("\n")
      : (opts.grade.rawStderr || opts.grade.rawStdout).slice(0, 2500);

  return [
    opts.basePrompt,
    `\n---\n## Attempt ${opts.turn} Failed at Stage: \`${opts.grade.stage}\``,
    "### Previous Code",
    `\`\`\`${opts.lang}\n${opts.previousCode.slice(0, 6000)}\n\`\`\``,
    "### Compiler / Test Diagnostics",
    "```text",
    diagLines.slice(0, 3000).trim(),
    "```",
    `\nFix ALL errors above. Do NOT invoke tools. Return ONLY the complete corrected file in a single fenced \`\`\`${opts.lang} code block.`,
  ].join("\n");
}

export function extractSolutionCode(rawText: string, lang: TargetLang): string {
  const langRegex = new RegExp("```(?:" + (lang === "blood" ? "blood|rust" : "rust") + ")\\s*\\r?\\n([\\s\\S]*?)```", "i");
  const m1 = rawText.match(langRegex);
  if (m1) return m1[1].trim() + "\n";

  const m2 = rawText.match(/```[a-zA-Z0-9_-]*\s*\r?\n([\s\S]*?)```/);
  if (m2) return m2[1].trim() + "\n";

  return rawText.trim() + "\n";
}

function withIsolatedDir<T>(prefix: string, fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function createAdapter(specStr: string, lang: TargetLang): ModelAdapter {
  const idx = specStr.indexOf(":");
  if (idx === -1) {
    throw new Error(`Invalid model spec "${specStr}". Expected "<provider>:<modelId>".`);
  }
  const provider = specStr.slice(0, idx);
  const modelId = specStr.slice(idx + 1);

  if (provider === "cli-codex") {
    return {
      provider,
      modelId,
      async complete(prompt: string): Promise<ModelResponse> {
        const t0 = Date.now();
        return withIsolatedDir("bloodbench-codex-", (emptyDir) => {
          const outFile = join(emptyDir, ".last-msg.txt");
          const env = { ...process.env };
          delete env.OPENAI_API_KEY;
          const res = spawnSync(
            "codex",
            [
              "exec",
              "-s",
              "read-only",
              "--ephemeral",
              "--skip-git-repo-check",
              "-C",
              emptyDir,
              "-m",
              modelId,
              "--json",
              "-o",
              outFile,
              "-",
            ],
            {
              input: prompt,
              encoding: "utf8",
              env,
              timeout: 180_000,
              maxBuffer: 16 * 1024 * 1024,
            },
          );
          if (res.status !== 0 && !existsSync(outFile)) {
            throw new Error(`codex failed (${res.status}): ${(res.stderr || res.stdout).slice(0, 600)}`);
          }
          let promptTokens: number | undefined;
          let completionTokens: number | undefined;
          let rawText = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";

          for (const line of (res.stdout ?? "").split(/\r?\n/)) {
            const t = line.trim();
            if (!t.startsWith("{")) continue;
            try {
              const ev = JSON.parse(t) as Record<string, unknown>;
              if (ev.type === "turn.completed" && ev.usage && typeof ev.usage === "object") {
                const u = ev.usage as Record<string, number>;
                promptTokens = (promptTokens ?? 0) + (u.input_tokens ?? 0);
                completionTokens = (completionTokens ?? 0) + (u.output_tokens ?? 0);
              }
              if (!rawText && ev.type === "item.completed" && ev.item && typeof ev.item === "object") {
                const item = ev.item as Record<string, unknown>;
                if (typeof item.text === "string") rawText = item.text;
              }
            } catch {
              // ignore non-json
            }
          }

          return {
            rawText,
            extractedCode: extractSolutionCode(rawText, lang),
            latencyMs: Date.now() - t0,
            promptTokens,
            completionTokens,
          };
        });
      },
    };
  }

  if (provider === "cli-claude") {
    return {
      provider,
      modelId,
      async complete(prompt: string): Promise<ModelResponse> {
        const t0 = Date.now();
        return withIsolatedDir("bloodbench-claude-", (emptyDir) => {
          const env = { ...process.env };
          delete env.ANTHROPIC_API_KEY;
          const res = spawnSync(
            "claude",
            ["-p", "--model", modelId, "--tools", "", "--no-session-persistence", "--output-format", "json"],
            {
              cwd: emptyDir,
              input: prompt,
              encoding: "utf8",
              env,
              timeout: 180_000,
              maxBuffer: 16 * 1024 * 1024,
            },
          );
          if (res.status !== 0) {
            throw new Error(`claude failed (${res.status}): ${(res.stderr || res.stdout).slice(0, 600)}`);
          }
          let rawText = res.stdout ?? "";
          let promptTokens: number | undefined;
          let completionTokens: number | undefined;
          let costUsd: number | undefined;
          try {
            const j = JSON.parse(rawText) as Record<string, unknown>;
            if (typeof j.result === "string") rawText = j.result;
            if (typeof j.total_cost_usd === "number") costUsd = j.total_cost_usd;
            const usage = j.usage as Record<string, number> | undefined;
            if (usage) {
              promptTokens =
                (usage.input_tokens ?? 0) +
                (usage.cache_read_input_tokens ?? 0) +
                (usage.cache_creation_input_tokens ?? 0);
              completionTokens = usage.output_tokens ?? 0;
            }
          } catch {
            // plain text fallback
          }
          return {
            rawText,
            extractedCode: extractSolutionCode(rawText, lang),
            latencyMs: Date.now() - t0,
            promptTokens,
            completionTokens,
            costUsd,
          };
        });
      },
    };
  }

  if (provider === "cli-agy") {
    return {
      provider,
      modelId,
      async complete(prompt: string): Promise<ModelResponse> {
        const t0 = Date.now();
        const res = spawnSync("agy", ["-p", "--model", modelId], {
          input: prompt,
          encoding: "utf8",
          timeout: 180_000,
          maxBuffer: 16 * 1024 * 1024,
        });
        if (res.status !== 0) throw new Error(`agy failed (${res.status}): ${(res.stderr || res.stdout).slice(0, 600)}`);
        const rawText = res.stdout ?? "";
        return { rawText, extractedCode: extractSolutionCode(rawText, lang), latencyMs: Date.now() - t0 };
      },
    };
  }

  if (provider === "cli-ollama") {
    return {
      provider,
      modelId,
      async complete(prompt: string): Promise<ModelResponse> {
        const t0 = Date.now();
        const baseUrl = (process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434").replace(/\/$/, "");
        const res = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: modelId,
            stream: false,
            think: false,
            options: { temperature: 0, num_ctx: 16384 },
            messages: [{ role: "user", content: prompt }],
          }),
        });
        if (!res.ok) {
          throw new Error(`ollama HTTP ${res.status}: ${(await res.text()).slice(0, 600)}`);
        }
        const data = (await res.json()) as {
          message?: { content?: string };
          prompt_eval_count?: number;
          eval_count?: number;
        };
        const rawText = data.message?.content ?? "";
        return {
          rawText,
          extractedCode: extractSolutionCode(rawText, lang),
          latencyMs: Date.now() - t0,
          promptTokens: data.prompt_eval_count,
          completionTokens: data.eval_count,
        };
      },
    };
  }

  if (provider === "openai") {
    return {
      provider,
      modelId,
      async complete(prompt: string): Promise<ModelResponse> {
        const apiKey = process.env.OPENAI_API_KEY;
        if (!apiKey) throw new Error("OPENAI_API_KEY is required for provider 'openai'.");
        const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
        const t0 = Date.now();
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelId,
            temperature: 0,
            messages: [{ role: "user", content: prompt }],
          }),
        });
        if (!res.ok) throw new Error(`OpenAI-compatible API error ${res.status}: ${await res.text()}`);
        const data = (await res.json()) as {
          choices: Array<{ message: { content: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const rawText = data.choices[0]?.message?.content ?? "";
        return {
          rawText,
          extractedCode: extractSolutionCode(rawText, lang),
          latencyMs: Date.now() - t0,
          promptTokens: data.usage?.prompt_tokens,
          completionTokens: data.usage?.completion_tokens,
        };
      },
    };
  }

  throw new Error(`Unknown model provider "${provider}".`);
}
