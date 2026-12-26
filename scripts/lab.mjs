import "../sdk/dom.mjs";
import { relations } from "./relations.mjs";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { reconstruct } from "../src/core/reconstruction.ts";
import { labExperiments } from "./research.mjs";
const sets = JSON.parse(readFileSync("tests/cfb/v7.json"));
const source = process.env.CE_REFERENCE;
const sdk = source ? await import(pathToFileURL(resolve(source))) : null;
const rows = sets.test;
const params = { threshold: Number(process.env.CE_THRESHOLD ?? 0.9) };
const summary = {};
for (const mode of ["baseline", "fixed", "adaptive", "no-score", "no-grid", "no-graph"]) {
  if (mode === "baseline" && !sdk) continue;
  let recovered = 0,
    fallback = 0,
    unsafe = 0,
    text = 0;
  const details = [];
  const times = [];
  for (const [id, [label, original, width]] of rows.entries()) {
    const start = performance.now();
    const r = mode === "baseline" ? null : reconstruct(original, params);
    let choice = r?.selected;
    if (mode === "fixed") choice = r.candidates.find((x) => x.algorithm === "aligned");
    if (mode === "no-score") choice = r.candidates[0];
    if (
      (mode === "no-grid" && choice?.shape.columns > 1) ||
      (mode === "no-graph" && choice?.shape.edges.length)
    )
      choice = undefined;
    let actual = choice?.shape.columns ?? 0;
    if (mode === "baseline") {
      const doc = sdk.parse(original);
      const nodes = sdk
        .nodeEntries(doc)
        .map((n) => n.node)
        .filter((b) => b.layout);
      actual =
        nodes.find((x) => x.layout.kind === "grid")?.layout.columns ??
        (nodes.some((n) => n.layout.arrow) ? 1 : 0);
    }
    times.push(performance.now() - start);
    const ok = width ? actual === width : !actual;
    if (width && ok) recovered++;
    if (!width && label && ok) fallback++;
    if (!width && !ok) unsafe++;
    if (r && r.original === original && (!choice || choice.metrics.retention)) text++;
    details.push({
      id,
      expected: width ?? 0,
      actual,
      ok,
      reason: r?.trace,
      candidates: r?.candidates.map((c) => ({
        algorithm: c.algorithm,
        shape: c.shape,
        metrics: c.metrics,
        score: c.score,
      })),
    });
  }
  const quantile = (q) => times.sort((a, b) => a - b)[Math.ceil(q * times.length) - 1];
  summary[mode] = {
    recovered,
    possible: rows.filter((x) => x[2]).length,
    fallback,
    unsafe,
    snapshots: runnable(mode) ? text : null,
    quantiles: [0.5, 0.95, 0.99].map(quantile),
    rss: process.memoryUsage.rss(),
    details,
  };
}
function runnable(m) {
  return m !== "baseline";
}
console.log(
  JSON.stringify({
    env: { node: process.version, platform: process.platform, cpu: cpus()[0].model },
    params,
    relations: relations(rows),
    experiments: labExperiments(assert),
    summary,
  }),
);
assert.equal(summary.adaptive.unsafe, 0);
assert.equal(summary.adaptive.recovered, summary.adaptive.possible);
assert.equal(summary.adaptive.snapshots, rows.length);
