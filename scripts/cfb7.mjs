import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { detectLoss, detectors, features } from "../src/core/perception.ts";
const bytes = readFileSync("tests/cfb/v7.json");
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  "6f539128c1354efa529e4de15f6ca72fac443a3103ccebd910cdeb35a0e1ce89",
);
const sets = JSON.parse(bytes);
function measure(classify, rows = sets.test) {
  let tp = 0,
    fp = 0,
    fn = 0,
    tn = 0,
    typed = 0;
  const misses = [];
  for (const [index, [label, text]] of rows.entries()) {
    const hits = classify(text);
    if (hits.length) {
      if (label) tp++;
      else fp++;
    } else if (label) fn++;
    else tn++;
    if (label && hits.includes(label)) typed++;
    if (label ? !hits.includes(label) : hits.length) misses.push(index);
  }
  const precision = tp / (tp + fp || 1),
    recall = tp / (tp + fn);
  return {
    tp,
    fp,
    fn,
    tn,
    typed,
    misses,
    precision,
    recall,
    f1: (2 * tp) / (2 * tp + fp + fn),
    fpr: fp / (fp + tn),
  };
}
const predict = (text, registry) => detectLoss(text, registry).map((x) => x.type);
const results = {};
for (const group of ["dev", "validation", "test"])
  results[group] = measure((t) => predict(t), sets[group]);
for (const key of Object.keys(detectors))
  results["without-" + key] = measure((t) =>
    predict(t, Object.fromEntries(Object.entries(detectors).filter(([k]) => k !== key))),
  );
const vec = (t) => {
  const f = features(t);
  return [
    f.short,
    f.numeric,
    Math.min(f.edges, 2) / 2,
    f.widths.filter((n) => n > 1).length / f.lines.length,
    Math.min(1, f.median / 40),
    Math.min(1, f.lines.length / 8),
  ];
};
const train = sets.dev.map(([label, t]) => [!!label, vec(t)]);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const centre = (xs) => xs[0].map((_, i) => mean(xs.map((x) => x[i])));
const dist = (x, y) => x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0);
const centres = [false, true].map((c) => centre(train.filter(([k]) => k === c).map(([, v]) => v)));
const nearest = (v, c) => Number(dist(v, c[1]) < dist(v, c[0]));
const trial = (fn) => measure((t) => (fn(vec(t)) ? ["untyped"] : []));
results.centroid = trial((v) => nearest(v, centres));
let clusters = centres;
for (let i = 0; i < 6; i++)
  clusters = [0, 1].map((k) =>
    centre(train.filter(([, v]) => nearest(v, clusters) === k).map(([, v]) => v)),
  );
results.kmeans = trial((v) => nearest(v, clusters));
results.density = trial((v) => v[0] > 0.8 && v[5] >= 0.375);
const normal = train.filter(([k]) => !k).map(([, v]) => dist(v, centres[0]));
const cutoff = mean(normal) + 2 * Math.sqrt(mean(normal.map((x) => (x - mean(normal)) ** 2)));
results.outlier = trial((v) => dist(v, centres[0]) > cutoff);
// Ordered shallow tree edit cost for two sibling forests. Each leaf has unit cost.
function edit(a, b) {
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, x] of a.entries()) {
    const row = [i + 1];
    for (const [j, y] of b.entries())
      row.push(Math.min(row[j] + 1, last[j + 1] + 1, last[j] + Number(x !== y)));
    last = row;
  }
  return last[b.length];
}
const shape = (t) =>
  features(t).clean.map((s) =>
    /^\d/.test(s) ? "number" : /\t| {2}/.test(s) ? "row" : /→|↔/.test(s) ? "edge" : "text",
  );
results.tree = measure((t) =>
  sets.dev.some(([label, x]) => label && edit(shape(x), shape(t)) === 0) ? ["untyped"] : [],
);
console.log(JSON.stringify(results, null, 2));
const score = results.test;
assert(
  score.precision >= 0.95 && score.recall >= 0.95 && score.fpr <= 0.01 && score.typed === score.tp,
);
