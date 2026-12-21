import { expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { analyze, sections, sourceIndex } from "../../src/core/evidence";
import { createDraft } from "../../src/core/draft";
import { parseQuantity } from "../../src/core/numeric";
import { conversationToJson } from "../../src/core/serialize/toJson";
import { formulas } from "../../src/core/interaction/recover";
import { mount, validateModel } from "../../src/core/interaction/runtime";
import { conversationToPlainText } from "../../src/core/ir";
import { fixture } from "../helpers";
const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;

it("retains uncertainty, precision, magnitude and units", () => {
  expect(parseQuantity("≈10,000")).toMatchObject({
    value: 10000,
    approximate: true,
    raw: "≈10,000",
  });
  expect(parseQuantity("1.42×10⁻¹⁴")).toMatchObject({
    value: 1.42e-14,
    exponent: -14,
    precision: 2,
  });
  expect(parseQuantity("约百分之九")).toMatchObject({ value: 9, unit: "%" });
  expect(parseQuantity("−12.10%")).toMatchObject({ value: -12.1, unit: "%", precision: 2 });
  expect(parseQuantity("≥10亿条")).toMatchObject({ value: 1e9, unit: "条", operator: "≥" });
  expect(parseQuantity("1.5 ± 0.2 ms")).toMatchObject({
    second: 0.2,
    unit: "ms",
    relation: "error",
  });
  expect(parseQuantity("3–9 kg")).toMatchObject({ second: 9, relation: "range" });
  expect(parseQuantity("0.00000001")?.value).toBe(1e-8);
  expect(parseQuantity("v3.4.1")).toBeUndefined();
  expect(parseQuantity("2026-09-10")).toBeUndefined();
});
it("retains headings and matches numeric cards in unit context", () => {
  const doc = parse(
    "# 2025\n\n## 1.2\n\n## 12\n\na / nm\n\n## 0.12345\n\n## ≈10,000\n\n### 9 / 10\n\n# 2025",
  );
  expect(sections(doc).map((h) => h.title)).toEqual(["2025", "1.2", "12", "2025"]);
  expect(sections(doc)[1].parent).toBe("ce-h-1");
  expect(analyze(doc).metrics[0].rows[0].quantity.value).toBe(0.12345);
});
it("groups multiline evidence and preserves the source and caveat", () => {
  const text =
    "1—11月民间投资：-12.1%\n1—11月商品房销售额：-14.7%\n1—11月房地产开发投资：-22.1%\n各指标统计周期、价格口径不同，不宜直接加总。";
  const source = "国家统计局12月15日发布的数据及人民日报原文。";
  for (const prefix of ["", "# 评述\n\n"]) {
    const doc = parse(prefix + text + "\n\n" + source);
    const data = analyze(doc);
    expect(data.metrics[0].rows.map((r) => r.quantity.value)).toEqual([-12.1, -14.7, -22.1]);
    expect(data.metrics[0].percentSum).toBeUndefined();
    expect(conversationToPlainText(doc)).toContain(source);
    expect(conversationToPlainText(doc)).toContain("不宜直接加总");
    expect(doc.messages[0].blocks.some((b) => b.type === "semantic" && b.kind === "stacked")).toBe(
      false,
    );
  }
  expect(analyze(parse(fixture("empiria.md"))).metrics[0].percentSum).toBe(100);
});
it("records safe DOM and text anchors, including a duplicated heading", () => {
  const text = "A\nA";
  const html =
    '<section><h2>A</h2><h2>A</h2><a href="javascript:alert(1)">bad</a><input type="range" aria-label="t" value="1"></section>';
  const doc = parse(text, html),
    source = sourceIndex({ html, text });
  const mapped = analyze(doc, source).anchors;
  expect(mapped[0].selected).not.toBe(mapped[1].selected);
  expect(source.nodes[mapped[0].line ?? -1].offset).toBe(0);
  expect(source.nodes.find((n) => n.tag === "a")?.attributes.href).toBeUndefined();
  expect(source.nodes.find((n) => n.tag === "input")?.attributes).toMatchObject({
    "aria-label": "t",
    value: "1",
  });
});
it("handles partial labels and explicit groups without inventing URLs", () => {
  const partial = parse("国家统计局+3");
  expect(analyze(partial).references[0]).toMatchObject({ additional: 3, missing: true });
  const group = parse(
    [
      "国家统计局+3",
      ...Array.from({ length: 4 }, (_, i) => "[S" + i + "](https://example.org/" + i + ")"),
    ].join("\n\n"),
  );
  expect(group.messages[0].blocks[0]).toMatchObject({ rule: "source-list@1" });
  const doc = parse("Oxford Academic\n\nhttps://example.org/article");
  expect(analyze(doc).references.at(-1)?.url).toBe("https://example.org/article");
  expect(parse(conversationToJson(doc)).messages).toEqual(doc.messages);
});
it("restores unchanged sidecars, rejects duplicate mappings and forged analysis", () => {
  const html =
    '<h2>Before</h2><cite><a href="https://example.org/p">Study</a></cite><input type="range" min="0" max="1" step="0.1" value="0" aria-label="x">';
  const doc = parse("", html),
    draft = createDraft(doc);
  const edited = draft.parse("text", draft.base.text.replace("Before", "After"), doc).conversation;
  expect(edited.messages[0].blocks.slice(1)).toEqual(doc.messages[0].blocks.slice(1));
  expect(draft.raw.html).toEqual(html);
  const twice = draft.parse("text", draft.base.text + "\n\n" + draft.base.text, doc).conversation;
  expect(twice.diagnostics.some((d) => d.code === "edit-conflict")).toBe(true);
  const data = JSON.parse(conversationToJson(edited));
  data.conversation.analysis.references = [{ url: "javascript:1", verification: "trusted" }];
  expect(analyze(parse(JSON.stringify(data))).references[0].url).toBe("https://example.org/p");
});
it("links named parameters across separators, refuses conflicting attributes and splits a pole", () => {
  const html =
    '<input type="range" aria-label="宽度 (x)" data-unit="mm" min="0" max="3" step="1" value="1"><p>公式：</p><p>y=2*x</p><p>check y=2</p>';
  expect(analyze(parse("", html)).edges.some((e) => e.relation === "operand")).toBe(true);
  expect(
    parse("", html.replace("data-unit", 'data-variable="z" data-unit')).diagnostics.some(
      (d) => d.code === "interaction-conflict",
    ),
  ).toBe(true);
  const root = document.createElement("div");
  mount(root, formulas("range x -1 1 0.1 1 mm\ny=1/x\ncurve x y"), true, false);
  expect(root.textContent).toContain("1mm");
  expect(root.querySelectorAll("polyline").length).toBeGreaterThanOrEqual(3);
});
it("requires complete tuples and refuses interpolation in multi-control replay", () => {
  const model = {
    version: 1,
    evidence: "synthetic",
    loss: "samples only",
    controls: ["u", "v"].map((id) => ({
      id,
      kind: "range",
      min: 0,
      max: 1,
      step: 1,
      initial: 0,
      value: 0,
    })),
    outputs: [],
    samples: [
      { at: [0, 0], text: "A" },
      { at: [1, 1], text: "B" },
    ],
  };
  const root = document.createElement("div");
  mount(root, validateModel(model), true, false);
  const inputs = root.querySelectorAll("input");
  inputs[0].value = "1";
  inputs[0].dispatchEvent(new Event("input"));
  expect(root.textContent).toContain("Unsampled");
  inputs[1].value = "1";
  inputs[1].dispatchEvent(new Event("input"));
  expect(root.textContent).toContain(" · B");
  model.samples[0].at = [0];
  expect(() => validateModel(model)).toThrow();
});
