import { readFileSync } from "node:fs";
import { preview } from "vite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const base = process.argv[2];
if (!base) throw Error("Pass directory containing baseline dist/");
const results = [[], []],
  versions = [process.argv[3] ?? "0.9.0", JSON.parse(readFileSync("package.json")).version];
for (let i = 0; i < 5; i++)
  for (const index of [i % 2, 1 - (i % 2)]) {
    const port = 4350 + i * 2 + index;
    const server = await preview({
      root: index ? "." : base,
      configFile: false,
      base: "/chat-exportable/",
      preview: { port, strictPort: true, host: "127.0.0.1" },
    });
    try {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ["scripts/bench-browser.mjs"],
        { env: { ...process.env, CE_BENCH_PORT: String(port) } },
      );
      const run = JSON.parse(stdout.split("JSON_RESULT ")[1]);
      if (run.version !== versions[index]) throw Error("Wrong browser build");
      results[index].push(run);
    } finally {
      server.httpServer.close();
    }
  }
const median = (a) => a.sort((a, b) => a - b)[2];
const rows = results[0][0].rows.map(({ target, inputBytes }, i) => {
  const [before, after] = results.map((r) => median(r.map((run) => run.rows[i].totalMs)));
  return { target, inputBytes, before, after, percent: 100 * (after / before - 1) };
});
console.log(JSON.stringify({ rows, results }));
if (rows.some((r) => r.percent > 10)) process.exitCode = 1;
