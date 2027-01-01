import { ensureToolchain } from "../packages/core/toolchain.ts";
import { runInBloodSandboxAsync } from "../packages/core/sandbox.ts";

const vers = (process.env.BLOOD_VERSIONS || "").split(/\s+/).filter(Boolean);
const warmFiles = {
  "package.blood": 'Package {\n    name: "warmup"\n    version: "0.1.0"\n}\n',
  "main.blood": "namespace warmup\n\npub fn ok(x: i32) -> std.os.Fd {\n    std.os.from_raw(x)\n}\n",
};

for (const v of vers) {
  console.log("Pre-caching & warming Blood", v);
  const tc = await ensureToolchain("/app", v);
  const res = await runInBloodSandboxAsync({
    toolchain: tc,
    files: warmFiles,
    mode: "check",
    engine: "vm",
    timeoutMs: 30_000,
  });
  console.log(`  warmed ${v}: stage=${res.stage} (${res.durationMs}ms)`);
}
