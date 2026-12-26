import { expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { identity, nodeEntries } from "../../src/core/identity";
import { applyTransaction, createHistory, type Operation } from "../../src/core/transaction";
import { analyze, originalEvidence } from "../../src/core/evidence";
import { createDraft } from "../../src/core/draft";
import { conversationToJson } from "../../src/core/serialize/toJson";
import { renderConversationInto } from "../../src/render/renderConversation";
import { compile } from "../../src/core/interaction/runtime";
import { formulas } from "../../src/core/interaction/recover";
import type { Conversation, SemanticBlock } from "../../src/core/types";
const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;
const select = (doc: Conversation, kind: string, i = 0) =>
  nodeEntries(doc).filter((n) => n.kind === kind)[i];
const widget = (doc: Conversation, i = 0) =>
  (select(doc, "interaction", i).node as SemanticBlock).interaction;
const model = "~~~ce-model\nrange x 0 2 1 0\ny=x+1\n~~~";

it("tracks explicit step targets, high water IDs, source lineage, undo, redo and reset", () => {
  const source = parse("# Alpha\n\nOne two\n\n## Beta\n\nOther");
  const h = createHistory(source);
  const p = select(source, "paragraph"),
    m = identity(source).nodes[0];
  function apply(id: string, op: Operation) {
    const revision = identity(h.current).revision;
    const step = h.apply({ ...op, id, origin: "user", revision });
    expect(step.version).toBe(revision + 1);
    expect(step.affected).toContain(id);
    return step;
  }
  const edit = apply(p.id, { type: "updateText", text: "Three four" });
  expect(edit.evidence).toContainEqual({ id: p.id, sources: p.sources });
  expect(select(h.current, "paragraph")).toMatchObject({ id: p.id, sources: p.sources });
  expect(originalEvidence(h.current).nodes[p.sources[0]].text).toBe("One two");
  apply(p.id, { type: "splitNode", offset: 5 });
  const newId = select(h.current, "paragraph", 1).id;
  expect(newId).not.toBe(p.id);
  apply(p.id, { type: "mergeNode", next: newId });
  const heading = select(h.current, "heading", 1);
  apply(heading.id, { type: "updateHeading", level: 1 });
  apply(heading.id, { type: "moveNode", index: 0, section: true });
  expect(select(h.current, "heading").id).toBe(heading.id);
  expect(h.current.title).toBe("Beta");
  apply(m.id, {
    type: "insertNode",
    message: m.id,
    index: 1,
    block: { type: "paragraph", children: [{ type: "text", value: "Other" }] },
  });
  const copy = select(h.current, "paragraph");
  expect(copy.id).not.toBe(newId);
  expect(copy.sources).toEqual([]);
  expect(copy.id).not.toBe(select(h.current, "paragraph", 1).id);
  apply(copy.id, { type: "deleteNode" });
  expect(select(h.undo(), "paragraph").id).toBe(copy.id);
  expect(select(h.redo(), "paragraph").id).not.toBe(copy.id);
  expect(() =>
    h.apply({ type: "updateText", id: p.id, origin: "user", text: "bad", revision: 0 }),
  ).toThrow();
  expect(h.reset().messages).toEqual(source.messages);
  expect(h.current.source.raw.text).toContain("One two");
  for (let i = 0; i < 35; i++) h.reset();
  for (let i = 0; i < 32; i++) expect(h.undo().messages).toEqual(source.messages);
  expect(() => h.undo()).toThrow();
});
it("validates updates to metric rows, references and linked outputs", () => {
  const doc = parse(
    "# Label\n\nTime: 4 ms\n\nRate: 90%\n\n[Paper](https://example.org)\n\n" + model,
  );
  const h = createHistory(doc);
  h.apply({
    type: "updateMetric",
    revision: 0,
    origin: "user",
    id: select(doc, "paragraph").id,
    label: "Time",
    quantity: "7 ms",
  });
  expect(analyze(h.current).metrics[0].rows[0].quantity.value).toBe(7);
  const id = select(doc, "inline:link").id;
  expect(() =>
    h.apply({ type: "updateReference", revision: 1, origin: "user", id, url: "javascript:bad" }),
  ).toThrow();
  h.apply({
    type: "updateReference",
    revision: 1,
    origin: "user",
    id,
    url: "https://example.org/updated",
  });
  expect(analyze(h.current).references[0].url).toBe("https://example.org/updated");
  const change = {
    type: "updateInteraction",
    revision: 2,
    origin: "user",
    id: select(doc, "interaction").id,
    values: { x: 2 },
  } as const;
  expect(() => h.apply({ ...change, values: { x: 100 } })).toThrow();
  h.apply(change);
  expect(widget(h.current)?.controls[0].value).toBe(2);
  expect(widget(doc)?.controls[0].value).toBe(0);
  const imported = parse(conversationToJson(h.current));
  expect(identity(imported)).toEqual(identity(h.current));
  expect(widget(imported)?.controls[0].value).toBe(2);
});
it("retains converted turns, edits citations and copies models without sharing state", () => {
  const html =
    '<article data-message-author-role="user"><p>Question</p><hr><p>A</p></article><article data-message-author-role="assistant"><h2>Test</h2><cite><a href="https://example.org/old">Paper</a></cite><input type="range" min="0" max="2" step="1" value="1" aria-label="x"></article>';
  const doc = parse("", html);
  const draft = createDraft(doc);
  const tail = draft.base.text.slice(draft.base.text.lastIndexOf("~~~ce-node"));
  const revised = draft.parse(
    "text",
    draft.base.text.replace("/old", "/new") + "\n\n" + tail,
    doc,
  ).conversation;
  expect(revised.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(analyze(revised).references[0].url).toBe("https://example.org/new");
  expect(select(revised, "interaction", 0).id).not.toBe(select(revised, "interaction", 1).id);
  const first = widget(revised);
  if (!first) throw Error("lost widget");
  first.controls[0].value = 2;
  expect(widget(revised, 1)?.controls[0].value).toBe(1);
  expect(revised.diagnostics.some((d) => d.code === "edit-conflict")).toBe(true);
  expect(draft.raw.html).toBe(html);
});
it("refuses dangling or contradictory model evidence and repeated entity claims", () => {
  const doc = parse(model);
  const invalid = createDraft(doc).parse("text", model.replace("x+1", "q+1"), doc).conversation;
  expect(invalid.diagnostics.map((d) => d.code)).toEqual(
    expect.arrayContaining(["interaction-rejected", "edit-conflict"]),
  );
  const data = JSON.parse(conversationToJson(doc));
  data.conversation.identity.nodes[1].id = "n1";
  expect(() => parse(JSON.stringify(data))).toThrow();
  expect(() =>
    applyTransaction(doc, {
      type: "insertNode",
      id: "n1",
      message: "n1",
      revision: 0,
      origin: "user",
      index: 0,
      block: {
        type: "semantic",
        kind: "diagram",
        level: "exact",
        geometry: "<svg onload='bad'/>",
        rule: "x",
        source: "x",
        blocks: [],
      },
    }),
  ).toThrow();
  for (const s of ["foo", "x", "constructor(x)", "if(1,x,y)"])
    expect(() => compile(formulas("range x 0 1 1 0\ny=" + s + "\nx=y"))).toThrow();
});
it("compares incremental DOM with full rendering and rejects aborted work", async () => {
  const original = parse("# One\n\nText\n\n## Next\n\nSame\n\nSame");
  const root = document.createElement("article");
  const options = { mode: "app", locale: "en" } as const;
  await renderConversationInto(root, original, options);
  const unchanged = root.querySelector(".ce-p");
  const d = createDraft(original);
  let previous = original;
  for (const text of [
    "# Hello\n\n" + d.base.text,
    d.base.text,
    d.base.text.replace("Next", "Next title"),
    d.base.text.replace("Text", "Text changed"),
  ]) {
    const result = d.parse("text", text, previous);
    expect(result.patch).toBeDefined();
    await renderConversationInto(root, result.conversation, { ...options, patch: result.patch });
    const full = document.createElement("article");
    await renderConversationInto(full, parse(text), options);
    expect(root.innerHTML).toBe(full.innerHTML);
    if (!text.includes("changed")) expect(root.querySelector(".ce-p")).toBe(unchanged);
    previous = result.conversation;
  }
  const controller = new AbortController();
  controller.abort();
  const last = root.innerHTML;
  await expect(
    renderConversationInto(root, original, { ...options, signal: controller.signal }),
  ).rejects.toThrow();
  expect(root.innerHTML).toBe(last);
});
it("replays generated document operations with a deterministic seed", () => {
  let seed = 92;
  for (let i = 0; i < 120; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const text = "# Section\n\nRepeated\n\n" + seed + " words\n\nRepeated";
    const doc = parse(text);
    expect(identity(parse(text))).toEqual(identity(doc));
    const h = createHistory(doc);
    h.apply({
      type: "moveNode",
      index: seed % 4,
      origin: "user",
      id: select(doc, "paragraph", seed % 3).id,
      revision: 0,
    });
    const ids = identity(h.current).nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(identity(parse(conversationToJson(h.current)))).toEqual(identity(h.current));
    expect(h.undo().messages).toEqual(doc.messages);
  }
});
it("rejects truncated and future transports, migrates previous schemas without IDs", () => {
  for (const [i, text] of ["# Hello", "A: 12%\n\nB: 2%", model].entries()) {
    const wire = JSON.parse(conversationToJson(parse(text)));
    expect(wire.schemaVersion).toBe(i + 1);
    delete wire.conversation.identity;
    const old = JSON.stringify(wire);
    expect(identity(parse(old)).nodes.length).toBeGreaterThan(1);
    expect(() => parse(old.slice(0, -4))).toThrow();
    wire.schemaVersion = 99;
    expect(() => parse(JSON.stringify(wire))).toThrow();
  }
});

it("keeps an HTML control and formula together and refuses stale dependencies", () => {
  const html =
    '<h2>Area</h2><input type="range" min="0" max="4" step="1" value="2" aria-label="x"><p>y=x*2</p><p>check y=4</p>';
  const doc = parse("", html);
  const draft = createDraft(doc);
  const edited = draft.parse("text", draft.base.text.replace("Area", "New area"), doc).conversation;
  expect(widget(edited)?.controls[0].value).toBe(2);
  const broken = draft.parse("text", draft.base.text.replace("y=x", "y=q"), edited).conversation;
  expect(broken.diagnostics.some((d) => d.code === "edit-conflict")).toBe(true);
  expect(select(broken, "interaction")).toBeUndefined();
  expect(analyze(parse("x+3")).references).toEqual([]);
});
