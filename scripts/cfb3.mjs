import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { createHash } from "node:crypto";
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
const { analyze, sections, sourceIndex } = await import("../src/core/evidence.ts");
const { sanitizeHref } = await import("../src/core/sanitize.ts");
const { parseQuantity } = await import("../src/core/numeric.ts");
const { createDraft } = await import("../src/core/draft.ts");
const { conversationToPlainText } = await import("../src/core/ir.ts");
const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;
const read = (file) => readFileSync(file, "utf8");
const results = [],
  failures = [],
  rates = {};
function check(category, test, id, expected, actual) {
  const ok = equal(expected, actual);
  const row = { category, test, id, expected, actual, ok };
  results.push(row);
  if (!ok) failures.push(row);
  const key = category + "/" + test;
  rates[key] ??= {
    total: 0,
    errors: 0,
    tp: 0,
    fp: 0,
    fn: 0,
    tn: 0,
  };
  const rate = rates[key];
  rate.total++;
  if (!ok) rate.errors++;
  if (expected === false || expected === null) rate[ok ? "tn" : "fp"]++;
  else if (ok) rate.tp++;
  else {
    rate.fn++;
    if (actual !== false && actual != null) rate.fp++;
  }
}
const hold = JSON.parse(read("tests/cfb/held-out-v3.json"));
for (const [s, n] of hold.quantities)
  check("heldOut", "number", s, n, parseQuantity(s)?.value ?? null);
for (const [s, v] of hold.sections)
  check("heldOut", "section", s, v, sections(parse("## " + s)).length === 1);
for (const [s, n] of [
  ["≈10,000", 10000],
  ["-12.1%", -12.1],
  ["-14.7%", -14.7],
  ["-22.1%", -22.1],
  ["约9%", 9],
  ["1.42×10⁻¹⁴", 1.42e-14],
])
  check("synthetic", "number", s, n, parseQuantity(s)?.value ?? null);
const text = read("tests/fixtures/empiria.md");
const sample = parse(text);
const a = analyze(sample, sourceIndex(sample.source.raw));
check(
  "synthetic",
  "groups",
  "A+B",
  [4, 3],
  a.metrics.map((m) => m.rows.length),
);
check(
  "synthetic",
  "binding",
  "A",
  ["正确识别目标", "正常通信被误报", "真阳性", "假阳性"],
  a.metrics[0]?.rows.map((r) => r.label),
);
check(
  "synthetic",
  "values",
  "A",
  [990, 10000, 9, 91],
  a.metrics[0]?.rows.map((r) => r.quantity.value),
);
check(
  "synthetic",
  "values",
  "B",
  [-12.1, -14.7, -22.1],
  a.metrics[1]?.rows.map((r) => r.quantity.value),
);
check(
  "negative",
  "falseChart",
  "B",
  false,
  sample.messages[0].blocks.some((b) => b.kind === "stacked"),
);
check(
  "negative",
  "guessURL",
  "labels",
  false,
  a.references.some((r) => !!r.url),
);
check(
  "synthetic",
  "aggregate",
  "sources",
  3,
  a.references.find((r) => r.name === "国家统计局+3")?.additional,
);
check("synthetic", "anchor", "title", true, a.anchors[0].nodes.length === 1);
const draft = createDraft(sample);
const edit = draft.parse("text", text.replace("统计阅读练习", "New"), sample).conversation;
check("synthetic", "edit", "title", "New", sections(edit)[0]?.title);
check("synthetic", "edit", "snapshot", true, draft.raw.text === text);
check("synthetic", "edit", "model", 1, edit.messages[0].blocks.filter((b) => b.interaction).length);
check(
  "synthetic",
  "roundtrip",
  "edit",
  true,
  equal(parse(conversationToJson(edit)).messages, edit.messages),
);
const html = '<p>Example <a href="https://example.org/a">Oxford Academic</a></p>';
const cite = analyze(parse("", html));
check("synthetic", "url", "inline", "https://example.org/a", cite.references[0]?.url);
check(
  "synthetic",
  "binding",
  "inline",
  true,
  cite.edges.some((e) => e.from === "m1/0" && e.to === "ref/0"),
);
const forged = JSON.parse(conversationToJson(parse("", html)));
forged.conversation.analysis.references[0].url = "javascript:alert(1)";
check(
  "negative",
  "forged",
  "url",
  false,
  analyze(parse(JSON.stringify(forged))).references.some((r) => r.url !== undefined && !sanitizeHref(r.url)),
);
for (const [id, model] of [
  "range x 0 1 1 0\ny=x\ncheck y=1",
  "range x 0 1 1 0\ny=constructor(x)",
  "range x 0 1 1 0\n0<=x<=3\ny=x",
].entries()) {
  check(
    "conflict",
    "interaction",
    id,
    false,
    parse("~~~ce-model\n" + model + "\n~~~").messages[0].blocks.some((b) => b.interaction),
  );
}
for (const s of ["1e999", "1e-999", "1".repeat(10000)])
  check("boundary", "overflow", s.slice(0, 10), false, !!parseQuantity(s));
const privateInputs = [];
for (const file of process.argv.slice(2)) {
  const data = read(file),
    id = createHash("sha256").update(data).digest("hex");
  const doc = parse(data),
    analysis = analyze(doc);
  const urls = [...data.matchAll(/\]\((https?:\/\/[^\s()]+)\)/g)]
    .map((m) => m[1])
    .filter((url) => !url.includes("google.com/s2/favicons"));
  const visible = conversationToPlainText(doc);
  const returned = parse(conversationToJson(doc));
  const revised = createDraft(doc).parse("text", data + "\n\n## CFB3", doc).conversation;
  const citations = analysis.references.filter((r) => r.doi).length;
  privateInputs.push({
    id,
    chars: data.length,
    doi: citations,
    headings: analysis.chapters.length,
    math: doc.stats.mathCount,
    models: doc.messages.flatMap((m) => m.blocks).filter((b) => b.interaction).length,
  });
  check("realMarkdown", "snapshot", id, true, doc.source.raw.text === data);
  check("realMarkdown", "roundtrip", id, true, equal(returned.messages, doc.messages));
  check("realMarkdown", "text", id, true, visible === conversationToPlainText(returned));
  check("realMarkdown", "edit", id, true, sections(revised).at(-1)?.title === "CFB3");
  check(
    "realMarkdown",
    "editRefs",
    id,
    true,
    equal(analyze(revised).references, analysis.references),
  );
  check("realMarkdown", "editMath", id, doc.stats.mathCount, revised.stats.mathCount);
  for (const [n, url] of urls.entries())
    check(
      "realMarkdown",
      "linkRetention",
      id + "/" + n,
      true,
      conversationToJson(doc).includes(url),
    );
  if (id.startsWith("5b6cf8d10a8ea309")) {
    check("realMarkdown", "Fe3C-sections", id, 7, analysis.chapters.length);
    check("realMarkdown", "Fe3C-Math", id, 5, doc.stats.mathCount);
    check("realMarkdown", "Fe3C-DOI", id, 6, citations);
    check(
      "realMarkdown",
      "Fe3C-incomplete",
      id,
      false,
      doc.messages.flatMap((m) => m.blocks).some((b) => b.interaction),
    );
  }
}
for (const r of Object.values(rates)) {
  const ratio = (a, b) => (b ? a / b : null);
  r.precision = ratio(r.tp, r.tp + r.fp);
  r.recall = ratio(r.tp, r.tp + r.fn);
  r.falsePositiveRate = ratio(r.fp, r.fp + r.tn);
  r.errorRate = r.errors / r.total;
  r.loss = ratio(r.fn, r.tp + r.fn);
}
console.log(JSON.stringify({ version: 3, privateInputs, rates, failures, results }));
if (failures.length) process.exitCode = 1;
