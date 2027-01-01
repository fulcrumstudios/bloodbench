import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SandboxResult } from "../core/types.ts";

export class QueueFullError extends Error {
  readonly statusCode = 503;
  constructor() {
    super("Server busy: sandbox queue is full, please retry in a few seconds");
    this.name = "QueueFullError";
  }
}

/**
 * Content-addressed verdict cache keyed by SHA-256(version + mode + code).
 * Avoids re-executing identical snippets across Blood Repro visitors.
 */
export class VerdictCache {
  private dir: string;
  private mem = new Map<string, SandboxResult>();
  private maxMemEntries = 500;
  private maxDiskEntries = 1_000;
  private writesSincePrune = 0;

  constructor(rootDir: string) {
    this.dir = join(rootDir, ".repro-store", "verdicts");
    mkdirSync(this.dir, { recursive: true });
  }

  key(version: string, mode: string, code: string): string {
    return createHash("sha256").update(`${version}\0${mode}\0${code}`).digest("hex").slice(0, 24);
  }

  get(version: string, mode: string, code: string): SandboxResult | null {
    const k = this.key(version, mode, code);
    const inMem = this.mem.get(k);
    if (inMem) return inMem;
    const file = join(this.dir, `${k}.json`);
    if (!existsSync(file)) return null;
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as SandboxResult;
      this.remember(k, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  set(version: string, mode: string, code: string, result: SandboxResult): void {
    if (result.stage === "timeout") return;
    const k = this.key(version, mode, code);
    this.remember(k, result);
    writeFileSync(join(this.dir, `${k}.json`), JSON.stringify(result), "utf8");
    this.writesSincePrune++;
    if (this.writesSincePrune >= 50) {
      this.writesSincePrune = 0;
      this.pruneDisk();
    }
  }

  private pruneDisk(): void {
    try {
      const files = readdirSync(this.dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => {
          const p = join(this.dir, f);
          return { p, mtimeMs: statSync(p).mtimeMs };
        });
      if (files.length <= this.maxDiskEntries) return;
      files.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const old of files.slice(0, files.length - this.maxDiskEntries)) {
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

  private remember(k: string, val: SandboxResult): void {
    if (this.mem.size >= this.maxMemEntries) {
      const firstKey = this.mem.keys().next().value;
      if (firstKey !== undefined) this.mem.delete(firstKey);
    }
    this.mem.set(k, val);
  }
}

/**
 * In-memory per-IP token-bucket rate limiter with automatic stale-bucket eviction.
 */
export class IpRateLimiter {
  private buckets = new Map<string, { tokens: number; lastRefillMs: number }>();
  private capacity: number;
  private refillPerSec: number;
  private lastSweepMs = Date.now();
  private maxBuckets = 5_000;

  constructor(capacity = 12, refillPerMin = 24) {
    this.capacity = capacity;
    this.refillPerSec = refillPerMin / 60;
  }

  allow(ip: string): { ok: boolean; retryAfterSec: number } {
    const now = Date.now();
    this.maybeSweep(now);

    const b = this.buckets.get(ip) ?? { tokens: this.capacity, lastRefillMs: now };
    const elapsed = (now - b.lastRefillMs) / 1000;
    b.tokens = Math.min(this.capacity, b.tokens + elapsed * this.refillPerSec);
    b.lastRefillMs = now;

    if (b.tokens >= 1) {
      b.tokens -= 1;
      this.buckets.set(ip, b);
      return { ok: true, retryAfterSec: 0 };
    }
    this.buckets.set(ip, b);
    const need = 1 - b.tokens;
    return { ok: false, retryAfterSec: Math.ceil(need / this.refillPerSec) };
  }

  private maybeSweep(now: number): void {
    if (now - this.lastSweepMs < 60_000 && this.buckets.size < this.maxBuckets) return;
    this.lastSweepMs = now;
    const staleAfterMs = 10 * 60_000;
    for (const [ip, b] of this.buckets) {
      if (now - b.lastRefillMs > staleAfterMs) this.buckets.delete(ip);
    }
    while (this.buckets.size >= this.maxBuckets) {
      const oldest = this.buckets.keys().next().value;
      if (oldest === undefined) break;
      this.buckets.delete(oldest);
    }
  }
}

/**
 * Bounded async semaphore so concurrent matrix/shrink requests cannot saturate CPU/RAM.
 */
export class ConcurrencyGate {
  private active = 0;
  private queue: Array<() => void> = [];
  private limit: number;
  private maxQueued: number;

  constructor(limit = 2, maxQueued = 16) {
    this.limit = limit;
    this.maxQueued = maxQueued;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      if (this.queue.length >= this.maxQueued) {
        throw new QueueFullError();
      }
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }

  stats(): { active: number; queued: number; limit: number } {
    return { active: this.active, queued: this.queue.length, limit: this.limit };
  }
}
