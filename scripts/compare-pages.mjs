import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
const root = process.argv[2];
assert(root, "Pass extracted release dist directory");
const site = process.env.CE_SITE_URL || "https://styayur.github.io/chat-exportable/";
const files = await readdir(root, { recursive: true, withFileTypes: true });
const jobs = files.filter((f) => f.isFile());
assert(jobs.some((f) => f.name === "index.html") && jobs.some((f) => f.name === "sw.js"));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const results = [];
async function worker() {
  while (jobs.length) {
    const entry = jobs.shift();
    const path = join(entry.parentPath, entry.name);
    const relative = path.slice(root.length).replaceAll("\\", "/").replace(/^\/+/, "");
    const expected = hash(await readFile(path));
    let actual;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const response = await fetch(new URL(relative, site), {
          redirect: "error",
          cache: "no-cache",
          signal: AbortSignal.timeout(30000),
        });
        actual = response.ok
          ? hash(new Uint8Array(await response.arrayBuffer()))
          : "HTTP " + response.status;
      } catch (error) {
        actual = error.message;
      }
      if (actual === expected) break;
      await pause(1500 * (attempt + 1));
    }
    results.push({ relative, expected, actual, ok: expected === actual });
  }
}
await Promise.all(Array.from({ length: 5 }, worker));
const failures = results.filter((r) => !r.ok);
console.log(
  JSON.stringify({
    site,
    count: results.length,
    failures,
    results: results.sort((a, b) => a.relative.localeCompare(b.relative)),
  }),
);
if (failures.length) process.exitCode = 1;
