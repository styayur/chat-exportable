import { JSDOM } from "jsdom";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
const dom = new JSDOM("<!doctype html>");
for (const key of [
  "window",
  "document",
  "DOMParser",
  "Node",
  "Element",
  "HTMLElement",
  "NodeFilter",
])
  globalThis[key] = dom.window[key];
const { buildConversation } = await import("../src/core/conversation.ts");
const { conversationToJson } = await import("../src/core/serialize/toJson.ts");
const { compile, validateModel, mount } = await import("../src/core/interaction/runtime.ts");
const seed = Number(process.env.CFB_SEED ?? randomInt(1, 2147483646));
let x = seed,
  maxError = 0;
const next = () => {
  x = (x * 16807) % 2147483647;
  return (x % 97) + 1;
};
const metrics = {},
  failures = [];
function check(key, ok, id) {
  metrics[key] ??= { pass: 0, total: 0 };
  const group = metrics[key];
  group.total++;
  if (ok) group.pass++;
  else failures.push([key, id]);
}
function parse(text, html = "") {
  const doc = buildConversation({ text, html }).conversation;
  const models = doc.messages.flatMap((m) =>
    m.blocks.flatMap((b) => (b.interaction ? [b.interaction] : [])),
  );
  return { doc, models };
}
const fence = (s) => "~~~ce-model\n" + s + "\n~~~";
const inputs = [
  '<input type="range" min="1" max="7" step="2" value="5" aria-label="w">',
  '<div role="slider" aria-label="w" aria-valuemin="1" aria-valuemax="7" aria-valuenow="5" step="2"></div>',
  '<input type="number" min="1" max="7" step="2" value="5" aria-label="w">',
];
for (const [i, input] of inputs.entries()) {
  const { models } = parse("", input);
  const c = models[0]?.controls[0];
  check("control", c?.kind === (i === 2 ? "number" : "range"), i);
  check("rangeState", c && c.min === 1 && c.max === 7 && c.step === 2 && c.value === 5, i);
  const fused = parse("", input + "<p>\\(area=w^2\\)</p>").models;
  check("domFormula", fused.length === 1 && compile(fused[0])().get("area") === 25, i);
}
for (let i = 0; i < 20; i++) {
  const a = next(),
    b = next(),
    v = "p" + next();
  const { models, doc } = parse(
    fence(
      "range " + v + " -5 5 0.5 0\nnumber q 0 100 1 " + b + "\ns=" + a + "*" + v + "^2+q\nz=s-q",
    ),
  );
  const m = models[0];
  check("heldOutCoefficients", models.length === 1, i);
  if (!m) continue;
  const run = compile(m);
  for (let j = 0; j <= 20; j++) {
    const n = j / 2 - 5;
    m.controls[0].value = n;
    m.controls[1].value = j;
    const values = run(),
      expected = a * n * n;
    const delta = Math.max(
      Math.abs(values.get("s") - (expected + j)),
      Math.abs(values.get("z") - expected),
    );
    maxError = Math.max(maxError, delta);
    check(j === 0 || j === 20 ? "boundary" : "linkedUpdates", delta < 1e-10, [i, j]);
  }
  check("roundtrip", isDeepStrictEqual(parse(conversationToJson(doc)).models, models), i);
}
const model = parse(readFileSync("tests/fixtures/reanimation.md", "utf8")).models[0];
const run = compile(model);
for (let i = 0; i <= 100; i++) {
  model.controls[0].value = i / 100;
  const delta = Math.abs(run().get("V") - 24);
  maxError = Math.max(maxError, delta);
  check("volume", delta < 1e-10, i);
}
for (const [i, text] of [
  "x=1\ny=3",
  "0<=t<=1\ny=t",
  "range x 0 1 1 0\ny=x+k",
  "range x 0 1 1 0\ny=x\ncheck y=5",
  "range x 0 1 0 0\ny=x",
  "range x 0 1 1 0\ny=1/x",
  "range x 0 1 1 2\ny=x",
  "range x 0 1 1 0\ny=z\nz=y",
].entries()) {
  const r = parse(fence(text));
  check(
    "negative",
    !r.models.length && r.doc.diagnostics.some((d) => d.code === "interaction-rejected"),
    i,
  );
}
for (const [i, expr] of [
  ["eval", 1],
  ["fetch", "t"],
  ["__proto__", 0],
  "constructor",
  ["+", 1, 2, 3],
  Array(22)
    .fill(0)
    .reduce((a) => ["cos", a], 1),
  Infinity,
  {},
  ["if", 1, 2, ["unknown", 0]],
].entries()) {
  let rejected = false;
  try {
    validateModel({ ...model, outputs: [{ id: "z", expr }], view: undefined });
  } catch {
    rejected = true;
  }
  check("unsafe", rejected, i);
}
const root = document.createElement("div");
const replay = {
  version: 1,
  evidence: "synthetic",
  loss: "no interpolation",
  outputs: [],
  controls: [{ id: "k", kind: "range", min: 0, max: 2, step: 1, initial: 0, value: 0 }],
  samples: [
    { at: 0, text: "A" },
    { at: 2, text: "B" },
  ],
};
mount(root, replay, true, false);
for (const [i, target] of ["A", "Unsampled", "B"].entries()) {
  const input = root.querySelector("input");
  input.value = String(i);
  input.dispatchEvent(new dom.window.Event("input"));
  check("replay", root.textContent.includes(" · " + target), i);
}
console.log(
  JSON.stringify({ version: 2, seed, provenance: "synthetic", maxError, metrics, failures }),
);
if (failures.length) process.exitCode = 1;
