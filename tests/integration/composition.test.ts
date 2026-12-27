import { it, expect } from "vitest";
import { fixture } from "../helpers";
import { buildConversation } from "../../src/core/conversation";
import { editField, editMessage, messageFields } from "../../src/core/workstation";
import { componentGraph } from "../../src/core/graph";
import { identity } from "../../src/core/identity";
import { conversationToJson, parseConversationJson } from "../../src/core/serialize/toJson";
it("edits fields without flattening tables, citations, diagrams or formula evidence", () => {
  const html = fixture("relations.html").replace(
    "</article>",
    '<table><tr><td colspan="2">Cell</td></tr></table><pre><code>hello</code></pre><math><semantics><annotation encoding="application/x-tex">x^2</annotation></semantics></math></article>',
  );
  const doc = buildConversation({ html, text: "" }).conversation;
  let current = doc;
  for (const [before, after] of [
    ["v0.10.1", "Blue"],
    ["解析耗时对比", "Results"],
    ["Cell", "Edited"],
    ["hello", "let a=2"],
    ["x^2", "x^3"],
  ]) {
    const field = messageFields(current, 0).find((f) => f.text === before)!;
    expect(field, before).toBeTruthy();
    const change = editField(current, field, after);
    expect(change.affected).toContain(field.id);
    current = change.after;
    expect(messageFields(current, 0).find((f) => f.id === field.id)?.text).toBe(after);
    expect(() => editField(current, field, "Stale")).toThrow();
  }
  expect(componentGraph(current).nodes.filter((n) => n.kind === "mark")).toHaveLength(6);
  expect(identity(current).nodes.map((n) => n.id)).toEqual(identity(doc).nodes.map((n) => n.id));
  expect(parseConversationJson(conversationToJson(current)).conversation.messages).toEqual(
    current.messages,
  );
  expect(() => editMessage(doc, 0, "user", "Title", "Flatten")).toThrow();
});

it("changes the chosen SVG text and its transcript atomically", () => {
  const doc = buildConversation({ html: fixture("relations.html"), text: "" }).conversation;
  const axis = messageFields(doc, 0).find((f) => f.kind === "svg:text" && f.text === "ms")!;
  const changed = editField(doc, axis, "time (ms)").after;
  expect(JSON.stringify(changed.messages).split("time (ms)")).toHaveLength(3);
  expect(componentGraph(changed).nodes.filter((n) => n.kind === "mark")).toHaveLength(6);
});
