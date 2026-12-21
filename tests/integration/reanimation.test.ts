import { expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { formulas } from "../../src/core/interaction/recover";
import { compile, validateModel, mount } from "../../src/core/interaction/runtime";
import { conversationToJson, parseConversationJson } from "../../src/core/serialize/toJson";
import { fixture } from "../helpers";
const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;
it("compiles actual displayed TeX, preserves the domain and conserves volume", () => {
  const doc = parse(fixture("reanimation.md"));
  const block = doc.messages[0].blocks.find((b) => b.type === "semantic" && b.interaction);
  if (block?.type !== "semantic" || !block.interaction) throw Error(JSON.stringify(doc.messages));
  const m = block.interaction,
    run = compile(m);
  for (let i = 0; i <= 100; i++) {
    m.controls[0].value = i / 100;
    const values = run();
    expect(values.get("V")).toBeCloseTo(24, 10);
    for (const [k, n] of [
      ["a", 2],
      ["b", 3],
      ["c", 4],
    ] as const)
      expect(values.get(k)).toBeCloseTo(n ** (1 - i / 100) * Math.cbrt(24) ** (i / 100), 10);
  }
  const json = conversationToJson(doc);
  expect(parseConversationJson(json).schemaVersion).toBe(3);
  expect(parse(json).messages).toEqual(doc.messages);
  expect(() => parse(json.replace('"version": 1', '"version": 9'))).toThrow();
});
it.each([
  "y=process(x)",
  "y=2/0",
  "y=unknown",
  "y=z\nz=y",
  "y=sqrt(-1)",
  "y=x\ncheck y=8",
  "y=x\n0<=x<=9",
  "y=" + "sin(".repeat(30) + "x" + ")".repeat(30),
])("rejects %s", (body) => {
  expect(() => formulas("range x 0 1 0.1 0\n" + body)).toThrow();
});
it("rejects hostile fields, prototypes and versions", () => {
  const m = formulas("range t 0 10 1 0\ny=t");
  for (const ext of [
    { version: 2 },
    { url: "x" },
    { outputs: [{ id: "constructor", expr: 1 }] },
    JSON.parse('{"__proto__":{"ok":true}}'),
  ])
    expect(() => validateModel({ ...m, ...ext })).toThrow();
});
it("recovers split HTML and requires matched plain evidence", () => {
  expect(
    parse("", "<p>\\<span>(a</span>+b\\)</p><p>\\begin{cases}a&amp;b<br>c&amp;d\\end{cases}</p>")
      .stats.mathCount,
  ).toBe(2);
  expect(parse("\\[x=1\\]", "<p>x=1</p>").stats.mathCount).toBe(1);
  expect(parse("\\[x=2\\]", "<p>x=1</p>").stats.mathCount).toBe(0);
});
it("retains code, prices and repeated independent formulas", () => {
  expect(
    parse("", "<p>Pay $5 or $8 <code>\\(n\\)</code> \\(n\\) and \\(n\\)</p>").stats.mathCount,
  ).toBe(2);
});
it("recomputes safely after invalid state", () => {
  const root = document.createElement("div"),
    m = formulas("number x -1 1 1 1\ny=1/x");
  mount(root, m, true, false);
  const input = root.querySelector("input")!;
  input.value = "0";
  input.dispatchEvent(new Event("input"));
  expect(root.textContent).toContain("Undefined");
  input.value = "-1";
  input.dispatchEvent(new Event("input"));
  expect(root.textContent).toContain("y = -1");
});
it("never interpolates discrete replay", () => {
  const m = formulas("range x 0 2 1 0\ny=x");
  m.outputs = [];
  m.samples = [
    { at: 0, text: "low" },
    { at: 2, text: "high" },
  ];
  const root = document.createElement("div");
  document.body.append(root);
  mount(root, m, true, true);
  const input = root.querySelector("input")!;
  for (const [value, s] of ["low", "Unsampled", "high"].entries()) {
    input.value = String(value);
    input.dispatchEvent(new Event("input"));
    expect(root.textContent).toContain(s);
  }
});
it.each(["tabs", "radio", "switch", "checkbox", "multi"] as const)("supports %s", (kind) => {
  const m = formulas("range x 0 1 1 0\ny=if(eq(x,0),2,4)");
  const c = m.controls[0];
  c.kind = kind;
  if (kind === "multi") c.max = 3;
  if (!["switch", "checkbox"].includes(kind)) c.labels = ["A", "B"];
  const root = document.createElement("div");
  document.body.append(root);
  mount(root, m, true, true);
  root.querySelectorAll("input")[c.labels ? 1 : 0].click();
  expect(root.textContent).toContain("y = 4");
});

it("leaves currency units and template syntax literal in HTML and Markdown", () => {
  const s = "Yuan/$, choose $8.50 or $10. Yuan/$. ${user.id} ${item.id}";
  for (const doc of [parse("## Price\n\n" + s), parse("", "<p>" + s + "</p>")]) {
    expect(doc.stats.mathCount).toBe(0);
  }
});
it("merges only an adjacent confirmed duplicate", () => {
  const html =
    '<p><math><annotation encoding="application/x-tex">a+b</annotation></math>\\(a+b\\)</p>';
  expect(parse("\\(a+b\\)", html).stats.mathCount).toBe(1);
  expect(parse("", html).stats.mathCount).toBe(2);
});
it("keeps split inline TeX and nested cases out of literal code", () => {
  const doc = parse(
    "\\(x+\ny\\)\n\n\\[\\begin{cases}a&\\begin{matrix}1&2\\\\3&4\\end{matrix}\\end{cases}\\]\n\n`\\(code\\)`",
  );
  expect(doc.stats.mathCount).toBe(2);
});
it.each(["curve x y", "rect x y", "bars x y", "stacked x y", "cell x y z"])(
  "draws %s safely",
  (view) => {
    const root = document.createElement("div");
    const m = formulas("number x 0 2 1 1\ny=sin(x)+1\nz=y^2\n" + view);
    mount(root, m, true, false);
    expect(root.querySelector("polyline")?.getAttribute("points")).toMatch(/^\d/);
    expect(root.querySelector("script,use,foreignObject")).toBeNull();
  },
);
