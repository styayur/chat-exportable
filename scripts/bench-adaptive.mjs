import "../sdk/dom.mjs";
import { readFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { reconstruct, scheduler } from "../src/core/reconstruction.ts";
import { formulas } from "../src/core/interaction/recover.ts";
import { compile } from "../src/core/interaction/runtime.ts";
import assert from "node:assert/strict";
const { dev, test } = JSON.parse(readFileSync("tests/cfb/v7.json"));
// A cost-sensitive routing experiment trained only on development families.
const policy = new Map();
const context = (text) =>
  [text.includes("\t"), /\d/.test(text), text.split("\n").length >= 3].join();
for (const [label, text, width] of dev) {
  const k = context(text),
    stats = policy.get(k) ?? [0, 0];
  stats[0] += width ? 1 : -0.2;
  stats[1] += label && !width ? 0.1 : 0;
  policy.set(k, stats);
}
const policies = {};
for (const name of ["always", "offline", "scheduled"]) {
  let calls = 0,
    misses = 0,
    wrong = 0;
  for (const [, text, width] of test) {
    const [run, skip] = policy.get(context(text)) ?? [0, 0];
    const active =
      name === "always" ||
      (name === "offline"
        ? run > skip
        : reconstruct(text, { limit: 0 }).findings.some((f) => f.path !== "inspect"));
    if (active) calls++;
    const actual = active ? reconstruct(text).selected?.shape.columns : undefined;
    if (width && actual !== width) misses++;
    if (actual && !width) wrong++;
  }
  policies[name] = { calls, misses, wrong };
}
// Constrained AST experiment. A missing closing parenthesis is only proposed
// when the independent check and parsed declaration both succeed.
const trials = [];
for (const check of [10, 11]) {
  const expression = "range x 0 10 1 4\nout=(x+1)*2".replace(")", "");
  const matches = [];
  for (let i = expression.indexOf("(") + 2; i <= expression.length; i++) {
    try {
      const m = formulas(
        expression.slice(0, i) + ")" + expression.slice(i) + "\ncheck out=" + check,
      );
      if (compile(m)().get("out") === check) matches.push(i);
    } catch {
      /* rejected syntax or check */
    }
  }
  trials.push({ check, matches });
}
assert.equal(trials[1].matches.length, 0);
assert(trials[0].matches.length > 0);
const runs = Number(process.env.CE_SOAK_ROUNDS || 1000);
if (!Number.isInteger(runs) || runs < 1 || runs > 20000) throw Error("rounds");
const heap = [],
  latency = [],
  start = performance.now();
for (let i = 0; i < runs; i++) {
  const session = scheduler({ timeoutMs: 250 });
  for (const [j, [, s, width]] of test.entries()) {
    const now = performance.now();
    const r = session.process(s, 0, j);
    latency.push(performance.now() - now);
    assert.equal(r?.selected?.shape.columns, width);
  }
  if (i % 100 === 0) {
    global.gc?.();
    heap.push(process.memoryUsage().heapUsed);
  }
}
latency.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    env: { node: process.version, os: process.platform, cpu: cpus()[0].model, memory: totalmem() },
    policies,
    trials,
    runs,
    samples: latency.length,
    durationMs: performance.now() - start,
    heap,
    peakKiB: process.resourceUsage().maxRSS,
    p: [0.5, 0.95, 0.99].map((q) => latency[Math.ceil(q * latency.length) - 1]),
  }),
);
