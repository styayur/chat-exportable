import fs from "node:fs";
import { expect, it } from "vitest";
import {
  parse,
  nodeEntries,
  exportJSON,
  validate,
  evaluateInteraction,
  grade,
  applyTransaction,
  identity,
  formulas,
  exportMarkdown,
} from "../../src/sdk";
import { fixture } from "../helpers";
const html = (s: string) => parse({ html: s, text: "" });
const widget = (doc: ReturnType<typeof parse>) => {
  const e = nodeEntries(doc).find(
    (e) => e.kind === "semantic:snapshot" && "interaction" in e.node && e.node.interaction,
  );
  if (!e || !("interaction" in e.node) || !e.node.interaction) throw Error("missing model");
  return { model: e.node.interaction, id: e.id };
};
it("retains a grid, numeric hues, segments, progress and scoped dependencies across JSON", () => {
  const doc = html(fixture("fidelity.html"));
  expect(validate(exportJSON(doc)).messages).toEqual(doc.messages);
  expect(exportMarkdown(doc)).toContain("green 75% / red 25%");
  const { model } = widget(doc);
  expect(grade(model)).toBe("I3");
  expect(evaluateInteraction(model, { k: 10, n: 7, w: 2 })).toMatchObject({
    copies: 70,
    mass: 140,
  });
  expect(() => evaluateInteraction(model, { k: 3 })).toThrow();
  const changed = fixture("fidelity.html").replace("check mass=108", "check mass=107");
  expect(grade(widget(html(changed)).model)).toBe("I1");
});
it("bypasses inert windows and deep saved page wrappers without losing turn order", () => {
  const shell = "<div>".repeat(55),
    end = "</div>".repeat(55);
  const doc = html(
    '<div style="display:none"><div data-dil-response>hidden-text</div></div>' +
      shell +
      '<div data-user-message-bubble>hello</div><div data-chatgpt-assistant-response><div data-response-body><div data-dil-response><div data-d-component=card><div data-d-component=grid style="grid-template-columns:repeat(2,1fr)"><div data-d-component=grid-item><h1 style="color:var(--color-text-success)">12</h1></div><div data-d-component=grid-item><h1 style="color:var(--color-text-danger)">7</h1></div></div></div></div></div></div>' +
      end,
  );
  expect(doc.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(exportJSON(doc)).not.toContain("hidden-text");
  expect(doc.messages[1].blocks[0]).toMatchObject({
    layout: { kind: "card" },
    blocks: [
      {
        layout: { kind: "grid", columns: 2 },
        blocks: [
          { blocks: [{ layout: { tone: "green" } }] },
          { blocks: [{ layout: { tone: "red" } }] },
        ],
      },
    ],
  });
});
it("keeps an unknown step explicit, permits a checked manual repair, rejects cycles and stale edits", () => {
  const d = html(
    "<div data-d-component=card><label>数量</label><input type=number value=3><div data-d-component=row><label>单重</label><p>5 g</p></div><div data-d-component=slider><span><span role=slider aria-label=Slider aria-valuemin=2 aria-valuemax=9 aria-valuenow=5></span></span></div></div>",
  );
  const { id, model } = widget(d);
  expect(model.controls).toMatchObject([
    { label: "数量", min: null, max: null, value: 3 },
    { label: "单重", unit: "g", step: "unknown", min: 2, max: 9, value: 5 },
  ]);
  expect(d.diagnostics.some((i) => i.code === "step-unknown")).toBe(true);
  const edit = {
    type: "repairBinding",
    id,
    origin: "user",
    revision: identity(d).revision,
    declaration: model.evidence + "\ntotal=p1*p2 [g]\ncheck total=15",
  } as const;
  const repaired = applyTransaction(d, edit).after;
  const bound = widget(validate(exportJSON(repaired))).model;
  expect(grade(model)).toBe("I1");
  expect(grade(bound)).toBe("I3");
  expect(bound.loss).toContain("User binding");
  expect(evaluateInteraction(bound, { p1: 6, p2: 8 }).total).toBe(48);
  expect(() => applyTransaction(repaired, edit)).toThrow();
  for (const expr of [
    "y=y+p1*p2",
    "y=fetch(p1*p2)",
    "y=p1*p2\ncheck y=9",
    "y=p1*missing",
    "y=p1*p2 [<svg>]",
  ])
    expect(() =>
      applyTransaction(d, { ...edit, declaration: model.evidence + "\n" + expr }),
    ).toThrow();
});
it("does not bind unrelated cards, guess equations from outputs or accept invalid ranges", () => {
  const doc = html(
    "<div class=card><input type=number aria-label=x value=2></div><div class=card><p>y=x*3</p></div>",
  );
  expect(grade(widget(doc).model)).toBe("I1");
  expect(() => formulas("range x * 10 1 3\ny=x+2")).toThrow();
  expect(() => formulas("number x * * 1 3\ny=x+2\ncurve x y")).toThrow();
  expect(html("<div role=slider aria-valuenow=5></div>").diagnostics.map((d) => d.code)).toContain(
    "numeric-incomplete",
  );
  expect(() => widget(html("<input type=number readonly value=9>"))).toThrow();
});
it("rejects hostile palettes, overflow, extra fields and indeterminate progress", () => {
  const d = html(
    '<meter min="-5" max="5" value="1"></meter><progress></progress><div><i style="width:80%;background:red"></i><i style="width:30%;background:blue"></i></div>',
  );
  expect(d.diagnostics.map((i) => i.code)).toContain("visual-partial");
  const raw = JSON.parse(exportJSON(d));
  const layout = raw.conversation.messages[0].blocks[0].layout;
  expect(layout.segments[0].percent).toBe(60);
  for (const bad of [
    { percent: 101 },
    { percent: -1 },
    { tone: "url(https://example.org)" },
    { style: "display:none" },
  ]) {
    layout.segments = [{ percent: 40, tone: "blue", ...bad }];
    expect(() => validate(JSON.stringify(raw))).toThrow();
  }
});

it("marks a unique product chain as unverified and refuses ambiguous or inconsistent totals", () => {
  const sample = JSON.parse(fs.readFileSync("tests/cfb/held-out-v6.json", "utf8")).html;
  const trial = (s: string) => parse({html:s, text:""}, {productTrial:true});
  const observed = html(sample);
  expect(widget(observed).model.outputs).toEqual([]);
  expect(observed.diagnostics.map(x=>x.code)).toContain("interaction-incomplete");
  expect(widget(validate(exportJSON(observed))).model.outputs).toEqual([]);
  const d = trial(sample);
  const model = widget(validate(exportJSON(d))).model;
  expect(model).toMatchObject({ hypothesis: true });
  expect(grade(model)).toBe("I1");
  expect(evaluateInteraction(model, { p2: 7, p3: 2 })).toMatchObject({ result1: 56, result2: 112 });
  expect(exportMarkdown(d)).toContain("Hypothesis");
  for (const bad of [
    sample.replace("120 kg", "12 kg"),
    sample.replace("5 kg", "5 MB"),
    sample.replace("24</h2>", "23</h2>"),
    sample.replace('value="8"', 'value="8"><input type=number value="1"'),
  ]) {
    expect(widget(html(bad)).model.outputs).toHaveLength(0);
    expect(widget(trial(bad)).model.outputs).toHaveLength(0);
  }
});
