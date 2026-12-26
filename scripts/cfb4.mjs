import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { createHash } from "node:crypto";
const { window } = new JSDOM("<!doctype html>");
for (const name of [
  "window",
  "document",
  "Node",
  "HTMLElement",
  "Element",
  "DOMParser",
  "NodeFilter",
  "XMLSerializer",
])
  globalThis[name] = window[name];
const { buildConversation } = await import("../src/core/conversation.ts");
const { analyze, sections } = await import("../src/core/evidence.ts");
const { identity, nodeEntries } = await import("../src/core/identity.ts");
const { createHistory } = await import("../src/core/transaction.ts");
const { createDraft } = await import("../src/core/draft.ts");
const { formulas } = await import("../src/core/interaction/recover.ts");
const { compile, grade, snapshot } = await import("../src/core/interaction/runtime.ts");
const { conversationToJson } = await import("../src/core/serialize/toJson.ts");
const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;
const rows = [];
function check(category, area, id, expected, measure) {
  try {
    const actual = measure();
    rows.push({ category, area, id, expected, actual, ok: equal(actual, expected) });
  } catch (error) {
    rows.push({ category, area, id, expected, error: error.message, ok: false });
  }
}
const rejects = (fn) => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};
const held = JSON.parse(readFileSync("tests/cfb/held-out-v4.json", "utf8"));
for (const [i, [s, expected]] of held.cases.entries())
  check("holdout", "semantics", "units-" + i, expected, () =>
    analyze(parse(s)).metrics.flatMap((g) =>
      g.rows.map((r) => [r.label, r.quantity.value, r.quantity.unit]),
    ),
  );
for (const [i, [s, expected]] of held.sources.entries())
  check(
    "holdout",
    "semantics",
    "source-" + i,
    expected,
    () => analyze(parse(s)).references[0]?.additional ?? null,
  );
for (const [i, [s, expected]] of held.turns.entries())
  check("holdout", "adapters", "roles-" + i, expected, () =>
    parse("", s).messages.map((m) => m.role),
  );
check(
  "positive",
  "semantics",
  "complement",
  100,
  () => analyze(parse("True hits: 15%\n\nFalse hits: 85%")).metrics[0].percentSum,
);
check(
  "negative",
  "semantics",
  "different bases",
  false,
  () => !!analyze(parse("Area: 15%\n\nPopulation: 85%")).metrics[0].percentSum,
);
check("unknown", "adapters", "generic fallback", ["unknown", "unknown data"], () => {
  const m = parse("", "<section><strange>unknown data</strange></section>").messages[0];
  return [m.role, m.blocks[0].children[0].value];
});
check("negative", "adapters", "role conflict", ["unknown"], () =>
  parse("", "<p data-role='user' data-author='assistant'>hello</p>").messages.map((m) => m.role),
);
const base = "# First\n\nAnchor words\n\n## Details\n\nSecond paragraph";
const initial = parse(base);
const id = (doc, i) => nodeEntries(doc).filter((e) => e.kind === "paragraph")[i];
const edit = (s) => createDraft(initial).parse("text", s, initial);
check(
  "positive",
  "continuity",
  "move and level",
  true,
  () =>
    id(edit("# Details\n\nSecond paragraph\n\n## First\n\nAnchor words").conversation, 0).id ===
    id(initial, 1).id,
);
check(
  "positive",
  "continuity",
  "source anchor",
  id(initial, 0).sources,
  () => id(edit(base.replace("words", "words here")).conversation, 0).sources,
);
check(
  "positive",
  "continuity",
  "copy",
  3,
  () =>
    new Set(
      nodeEntries(edit(base + "\n\nAnchor words").conversation)
        .filter((e) => e.kind === "paragraph")
        .map((e) => e.id),
    ).size,
);
check("conflict", "continuity", "stale version", true, () =>
  rejects(() =>
    createHistory(initial).apply({
      id: id(initial, 0).id,
      type: "deleteNode",
      revision: 2,
      origin: "user",
    }),
  ),
);
check("positive", "continuity", "history", true, () => {
  const h = createHistory(initial);
  const change = h.apply({
    type: "moveNode",
    revision: 0,
    id: id(initial, 0).id,
    index: 3,
    origin: "user",
  });
  return (
    equal(h.undo().messages, initial.messages) && equal(h.redo().messages, change.after.messages)
  );
});
const model = "range r 0 4 1 2 mm\nalias x=r mm\ny(x)=pi*x^2\nz=y*2\ncheck y=12.566370614359172";
check("positive", "interaction", "alias and constant", Math.PI * 8, () =>
  compile(formulas(model))().get("z"),
);
for (const [i, bad] of [
  model.replace("r mm", "r s"),
  model.replace("12.566", "22.566"),
  model.replace("y*2", "z*2"),
  "0<=x<=1\ny(x)=x^2",
  "range a 0 1 1 0\ny=constructor(a)",
].entries())
  check("conflict", "interaction", "reject-" + i, true, () => rejects(() => formulas(bad)));
const state = {
  version: 1,
  evidence: "manual",
  loss: "finite",
  controls: ["x", "y"].map((id) => ({
    id,
    kind: "range",
    min: 0,
    max: 1,
    step: 1,
    value: 0,
    initial: 0,
  })),
  outputs: [],
  samples: [
    { at: [0, 0], text: "A" },
    { at: [1, 1], text: "B" },
  ],
};
check(
  "positive",
  "interaction",
  "sampled",
  true,
  () => grade(state) === "I2" && snapshot(state).endsWith(" · A"),
);
state.controls[0].value = 1;
check("negative", "interaction", "unsampled", true, () => snapshot(state).includes("Unsampled"));
const rich = "~~~ce-model\n" + model + "\n~~~";
check("positive", "interaction", "move current state", true, () => {
  const d = parse("# Model\n\n" + rich + "\n\n# Text\n\nBody");
  d.messages[0].blocks.find((b) => b.interaction).interaction.controls[0].value = 3;
  const next = createDraft(d).parse(
    "text",
    "# Text\n\nEdited\n\n# Model\n\n" + rich,
    d,
  ).conversation;
  return next.messages[0].blocks.find((b) => b.interaction).interaction.controls[0].value === 3;
});
for (const [i, tail] of [
  "~~~js\n\nopen",
  "- A\n  - new",
  "$$\ny=2\n$$",
  "> quote\nnext",
  "|x|y|\n|---|---|\n|1|2|",
  "[x][ref]\n\n[ref]: https://example.org",
  rich,
  "3%\n\nA: 2%",
  "x\n---",
  "Assistant: hello",
].entries())
  check("boundary", "incremental", "fallback-" + i, true, () => {
    const text = base + "\n\n" + tail;
    const actual = edit(text);
    return !actual.patch && equal(actual.conversation.messages, parse(text).messages);
  });
let seed = 0x5739;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed;
};
for (let i = 0; i < 64; i++) {
  const s = base.split("\n\n");
  const pos = random() % s.length;
  const operation = (random() >>> 12) % 3;
  const t = "变更 " + random();
  if (operation === 0) s[pos] += " " + t;
  if (operation === 1) s.splice(pos, 0, t);
  if (operation === 2) s.splice(pos, 1);
  const value = s.join("\n\n");
  check("generated", "incremental", "seed-5739-" + i, true, () => {
    const actual = edit(value),
      d = actual.conversation,
      full = parse(value);
    return (
      !!actual.patch &&
      equal(full.messages, d.messages) &&
      equal(full.stats, d.stats) &&
      equal(analyze(full), analyze(d)) &&
      full.title === d.title
    );
  });
}
check("positive", "serialization", "identity roundtrip", true, () =>
  equal(identity(initial), identity(parse(conversationToJson(initial)))),
);
for (const [i, mutate] of [
  (v) => {
    v.version = 8;
  },
  (v) => {
    v.nodes[1].id = v.nodes[0].id;
  },
  (v) => {
    v.nodes[0].sources = [-1];
  },
].entries())
  check("negative", "serialization", "bad id-" + i, true, () => {
    const x = JSON.parse(conversationToJson(initial));
    mutate(x.conversation.identity);
    return rejects(() => parse(JSON.stringify(x)));
  });
for (const file of process.argv.slice(2)) {
  const data = readFileSync(file, "utf8"),
    hash = createHash("sha256").update(data).digest("hex");
  const doc = parse(data);
  const revised = createDraft(doc).parse("text", data + "\n\n## Continuity", doc).conversation;
  check("authorizedMarkdown", "serialization", hash + "-identity", true, () =>
    equal(identity(revised), identity(parse(conversationToJson(revised)))),
  );
  check("authorizedMarkdown", "continuity", hash + "-refs", true, () =>
    equal(analyze(doc).references, analyze(revised).references),
  );
  check(
    "authorizedMarkdown",
    "continuity",
    hash + "-headings",
    true,
    () => sections(doc).length + 1 === sections(revised).length,
  );
}
const summary = {};
for (const row of rows) {
  summary[row.category] ??= { total: 0, passed: 0 };
  const totals = summary[row.category];
  totals.total++;
  if (row.ok) totals.passed++;
}
console.log(JSON.stringify({ version: 4, seed: "5739", summary, rows }, null, 2));
if (rows.some((row) => !row.ok)) process.exitCode = 1;
