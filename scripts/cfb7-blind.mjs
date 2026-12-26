import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { isDeepStrictEqual as equal } from "node:util";
import { reconstruct } from "../src/core/reconstruction.ts";

function frozen(file, digest) {
  const bytes = readFileSync("tests/cfb/" + file + ".json");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
  const data = JSON.parse(bytes);
  assert.equal(data.provenance, "synthetic");
  assert.equal(data.capturedAt, null);
  assert.equal(data.rows.length, 105);
  return data.rows;
}
// Commit predictions before opening the reference. Each ablation reuses the same
// proposal pool, threshold and budget, changing only which results can be selected.
function panel(name, inputs, labels) {
  const predictions = frozen(name + "-inputs", inputs).map(([id, text]) => {
    const result = reconstruct(text);
    const chosen = result.selected;
    return {
      id,
      detected: !!result.findings.length,
      limited: result.trace.includes("limit"),
      chosen,
    };
  });
  const truth = new Map(
    frozen(name + "-truth", labels).map(([id, family, key]) => [id, { family, key }]),
  );
  assert.equal(truth.size, predictions.length);
  assert.equal(new Set(predictions.map((p) => p.id)).size, truth.size);
  function matches(s, k) {
    if (k.rows)
      return (
        equal(s.rows, k.rows) &&
        s.columns === k.rows[0].length &&
        !s.edges.length &&
        !s.parents.length
      );
    if (k.edges)
      return (
        equal(
          s.edges.map((e) => [e.from, e.to, e.both]),
          k.edges,
        ) && s.columns === 1
      );
    if (k.parents)
      return equal(s.parents, k.parents) && equal(s.rows.flat(), k.labels) && s.columns === 1;
    return false;
  }
  function score(allow) {
    let tp = 0,
      tn = 0,
      fp = 0,
      fn = 0,
      recoverable = 0,
      correct = 0,
      wrong = 0,
      abstain = 0,
      limited = 0,
      missed = 0;
    const misses = {};
    for (const p of predictions) {
      const { family, key } = truth.get(p.id);
      if (p.detected) {
        if (key) tp++;
        else fp++;
      } else if (key) {
        fn++;
        misses[family] = (misses[family] ?? 0) + 1;
      } else tn++;
      const target = key && Object.keys(key).length > 0;
      if (target) recoverable++;
      if (p.limited) limited++;
      if (p.chosen && allow(p.chosen.algorithm)) {
        if (target && matches(p.chosen.shape, key)) correct++;
        else wrong++;
      } else if (key) {
        if (p.detected) abstain++;
        else missed++;
      }
    }
    const n = predictions.length;
    return {
      n,
      tp,
      tn,
      fp,
      fn,
      recoverable,
      correct,
      wrong,
      abstain,
      missed,
      limited,
      misses,
      accuracy: (tp + tn) / n,
      recall: tp / (tp + fn),
      correctRate: correct / recoverable,
      wrongRate: wrong / (correct + wrong || 1),
      falseTriggerRate: fp / (fp + tn),
      abstentionRate: abstain / tp,
    };
  }
  const results = {
    fixed: score((a) => a === "aligned"),
    withoutGraph: score((a) => a !== "adjacency"),
    withoutTree: score((a) => a !== "indent"),
    adaptive: score(() => true),
  };

  for (const r of Object.values(results)) {
    assert.equal(r.wrong, 0);
    assert.equal(r.fp, 0);
    assert.equal(r.recoverable, 15);
    assert.equal(r.tp + r.fn, 45);
    assert.equal(r.correct + r.abstain + r.missed, 45);
  }
  assert.equal(results.adaptive.correct, 15);
  assert.equal(results.fixed.correct, 5);
  assert.equal(results.withoutTree.correct, 10);
  assert.equal(results.withoutGraph.correct, 10);
  assert.equal(results.adaptive.tp, 45);
  return results;
}
const regression = panel(
  "freeze",
  "4574ef0de1bf5bdb3d00be6352a07d4a02a1c7cb4e71ba9dc9c6d44f2749dd33",
  "14f90f3e8d450d46303ff1343d73ad212088218fa7bb77ca16e2e33fb2fcbc54",
);
const confirmation = panel(
  "confirm",
  "acecf8bfe7210f34b9148b0dd1b7621325d85e53a9c24c1e63165ad04e5e92cc",
  "e3bc74cff1617730b731da7cdccd63c4077403a5f8e4c9ecc2d738c532766a2c",
);
console.log(JSON.stringify({ regression, confirmation }, null, 2));
