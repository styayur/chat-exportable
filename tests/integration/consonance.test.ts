import { it, expect } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { connections, spaces } from "../../src/core/layout";
import { createHistory } from "../../src/core/transaction";
import { nodeEntries, identity } from "../../src/core/identity";
import { conversationToJson } from "../../src/core/serialize/toJson";
import { conversationToMarkdown } from "../../src/core/serialize/toMarkdown";
import { createDraft } from "../../src/core/draft";
import { validateModel, transition, grade, mount } from "../../src/core/interaction/runtime";
import { buildOfflineHtml } from "../../src/export/exportHtml";
import { fixture } from "../helpers";
const parse = (html = "", text = "") => buildConversation({ html, text }).conversation;
const sample = () => parse(fixture("consonance.html"));
function quiz(doc = sample()) {
  const b = doc.messages[0].blocks.find((b) => b.type === "semantic" && b.interaction);
  if (b?.type !== "semantic" || b.interaction?.version !== 2) throw Error("Missing component");
  return b.interaction;
}
it("binds explicit connectors to scoped IDs and preserves two parallel branches", () => {
  const doc = sample();
  expect(connections(doc).map((e) => [e.from, e.arrow, e.to])).toEqual([
    ["n5", "↓", "n12"],
    ["n12", "↓", "n19"],
    ["n19", "↓", "n33"],
    ["n33", "↓", "n38"],
    ["n38", "↓", "n42"],
  ]);
  expect(nodeEntries(doc).find((e) => e.id === "n19")?.node).toMatchObject({
    layout: { kind: "grid", columns: 2 },
    blocks: [{ layout: { kind: "card" } }, { layout: { kind: "card" } }],
  });
  expect(doc.messages[0].blocks).toHaveLength(3);
  expect(nodeEntries(doc).find((e) => e.kind === "interaction")?.sources.length).toBeGreaterThan(0);
  expect(connections(parse("<div class=card>A</div><div class=card>B</div>"))).toEqual([]);
  expect(connections(parse("", "Top\n↓\nA｜B\n↓\nEnd"))).toHaveLength(2);
  expect(
    parse('<div data-layout="flow">A</div>').diagnostics.some(
      (d) => d.code === "connector-unknown",
    ),
  ).toBe(true);
});
it("accepts bounded declarations for all container types", () => {
  for (const kind of spaces.filter((k) => k !== "connector")) {
    const d = parse('<section data-layout="' + kind + '"><p>Alpha</p></section>');
    expect(d.messages[0].blocks[0]).toMatchObject({ layout: { version: 1, kind } });
  }
});
it("keeps scoped state and lineage in JSON, archived snapshots and typed copies", async () => {
  const doc = sample();
  const m = quiz(doc);
  expect(m.controls.map((c) => c.value)).toEqual([-1, 1]);
  expect(grade(m)).toBe("I1");
  expect(() => transition(m, { type: "submit" })).toThrow();
  transition(m, { type: "choose", id: "q1", value: 1 });
  transition(m, { type: "submit" });
  const json = conversationToJson(doc);
  expect(JSON.parse(json).schemaVersion).toBe(4);
  const restored = parse("", json);
  expect(identity(restored)).toEqual(identity(doc));
  expect(quiz(restored)).toEqual(m);
  expect(conversationToMarkdown(restored)).toContain("两项");
  const { html } = await buildOfflineHtml(restored);
  const tree = new DOMParser().parseFromString(html, "text/html");
  expect(tree.querySelector("script,form,input,button,iframe,[src]")).toBeNull();
  expect(tree.querySelector(".ce-component")?.textContent).toContain("☑ 两项");
  const h = createHistory(restored);
  const msg = restored.messages[0];
  const added = h.apply({
    type: "insertNode",
    message: "n1",
    id: "n1",
    revision: 0,
    origin: "user",
    index: 3,
    block: msg.blocks[1],
  }).after;
  const links = connections(added);
  expect(links).toHaveLength(10);
  expect(new Set(links.map((e) => e.from)).size).toBe(10);
  expect(connections(h.undo())).toEqual(connections(doc));
  expect(connections(h.redo())).toEqual(links);
  const copied = h.apply({
    type: "insertNode",
    message: "n1",
    id: "n1",
    revision: 3,
    origin: "user",
    index: 0,
    block: msg.blocks[2],
  }).after;
  transition(quiz(copied), { type: "reset" });
  expect(copied.messages[0].blocks[3]).toMatchObject({ interaction: { submitted: true } });
});
it("moves nested cards with their IDs and rejects edits atomically", () => {
  const h = createHistory(sample());
  const n = h.apply({ type: "moveNode", id: "n26", index: 0, origin: "user", revision: 0 }).after;
  const id = nodeEntries(n).find((e) => e.id === "n26");
  expect(id?.node).toMatchObject({
    blocks: [{ children: [{ children: [{ value: "空间查询内核" }] }] }, { type: "paragraph" }],
  });
  const b = id?.node;
  if (!b || !("type" in b) || b.type !== "semantic" || !b.layout) throw Error();
  const current = b.layout;
  expect(() =>
    h.apply({
      type: "updateLayout",
      layout: { ...current, span: 200 },
      revision: 1,
      id: "n26",
      origin: "user",
    }),
  ).toThrow();
  expect(h.current).toBe(n);
  const after = h.apply({
    type: "updateLayout",
    layout: { ...b.layout, note: "edited" },
    revision: 1,
    id: "n26",
    origin: "user",
  }).after;
  expect(nodeEntries(after).find((e) => e.id === "n26")?.node).toMatchObject({
    layout: { note: "edited" },
  });
});
it("rejects forged behavior, invalid states, extreme depth and expansion", () => {
  const m = quiz();
  for (const extra of [
    { action: "https://example.org" },
    { submitted: true },
    { controls: Array(25).fill(m.controls[0]) },
    JSON.parse('{"__proto__":{"x":1}}'),
    { controls: [{ ...m.controls[0], value: 100 }] },
    { outputs: [{ id: "x", expr: "x" }] },
  ])
    expect(() => validateModel({ ...m, ...extra })).toThrow();
  expect(() => parse("<div class=card>".repeat(30) + "x" + "</div>".repeat(30))).toThrow();
  expect(() => parse("<div class=card>x</div>".repeat(2049))).toThrow();
  expect(() => parse("<div><p>A</p><p>↓</p>".repeat(2) + "x" + "</div>".repeat(2))).not.toThrow();
  expect(() => parse("<p>A</p><p>↓</p>".repeat(513) + "<p>B</p>")).toThrow();
  const json = conversationToJson(sample());
  expect(() => parse("", json.replace('"columns": 2', '"columns": 999'))).toThrow();
});
it("requires explicit ARIA panels and never assumes hidden content", () => {
  const doc = parse(
    "<div role=tablist><button role=tab aria-selected=true aria-controls=a>A</button><button role=tab aria-controls=b>B</button></div><div id=a>One</div><div id=b>Two</div>",
  );
  const m = quiz(doc),
    root = document.createElement("div");
  document.body.append(root);
  mount(root, m, true, false);
  expect(root.textContent).toContain("One");
  root.querySelectorAll("input")[1].click();
  expect(root.textContent).toContain("Two");
  root.remove();
  const partial = quiz(parse(doc.source.raw.html.replace("id=b", "id=b hidden")));
  expect(grade(partial)).toBe("I1");
  expect(JSON.stringify(partial)).not.toContain("Two");
  const disclosure = quiz(
    parse("<button aria-controls=p aria-expanded=true>More</button><div id=p>Visible</div>"),
  );
  expect(disclosure.kind).toBe("accordion");
});
it("supports isolated edits between closed code, math and emphasis", () => {
  const text = "# Lab\n\n~~~js\nconst x = 1\n~~~\n\n**Notes**\n\n$x$";
  const doc = parse("", text),
    value = text.replace("Notes", "Observations");
  const edit = createDraft(doc).parse("text", value, doc);
  expect(edit.patch).toBeDefined();
  expect(edit.conversation.messages).toEqual(parse("", value).messages);
  expect(edit.conversation.stats).toEqual(parse("", value).stats);
});
it("declines ambiguous groups without guessing answers", () => {
  const d = parse(
    "<fieldset><legend>Pick</legend><label><input type=radio>Alpha</label><label><input type=radio>Beta</label></fieldset>",
  );
  expect(d.diagnostics.some((d) => d.code === "component-incomplete")).toBe(true);
  expect(nodeEntries(d).some((e) => e.kind === "interaction")).toBe(false);
});
