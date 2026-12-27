import { it, expect } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { conversationToJson } from "../../src/core/serialize/toJson";
import { LIMITS } from "../../src/core/limits";

it("round trips compact JSON exceeding clipboard text budget, keeps plain input bounded", () => {
  const c = buildConversation({ text: "test", html: "" }).conversation;
  c.messages[0].blocks = [{ type: "code", code: "<".repeat(360000), highlight: false }];
  const text = conversationToJson(c);
  expect(text.length).toBeGreaterThan(LIMITS.maxTextChars);
  expect(buildConversation({ text, html: "" }).conversation.messages).toEqual(c.messages);
  expect(() =>
    buildConversation({ text: "x".repeat(LIMITS.maxTextChars + 1), html: "" }),
  ).toThrow();
});

import { acquire, splitExport } from "../../src/core/acquisition";
it("chooses only explicit ancestors and records alternate nodes", () => {
  const raw = {
    text: JSON.stringify({
      mapping: {
        a: { message: { author: { role: "user" }, content: { parts: ["question"] } } },
        b: { parent: "a", message: { author: { role: "assistant" }, content: { parts: ["old"] } } },
        c: { parent: "a", message: { author: { role: "assistant" }, content: { parts: ["new"] } } },
      },
      current_node: "c",
    }),
    html: "",
  };
  const doc = acquire(raw).conversation;
  expect(doc.lineage?.[1].active).toBe(false);
  expect(doc.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(JSON.stringify(doc.messages)).not.toContain("old");
  expect(acquire({ text: conversationToJson(doc), html: "" }).conversation.lineage).toEqual(
    doc.lineage,
  );
  expect(() =>
    acquire({ text: raw.text.replace('"current_node":"c"', '"current_node":"z"'), html: "" }),
  ).toThrow();
});
it("recognizes explicit vendor and local records, preserves unknown roles", () => {
  const items = splitExport(
    JSON.stringify([
      {
        chat_messages: [
          { sender: "human", text: "hello" },
          { sender: "assistant", text: "hi", attachments: [{}] },
        ],
      },
      {
        mapping: {
          a: { message: { content: { fragments: [{ type: "REQUEST", content: "hi" }] } } },
        },
      },
      { platform: "Qwen", messages: [{ role: "untrusted", content: "text" }] },
    ]),
  );
  const docs = items.map((i) => acquire(i).conversation);
  expect(docs.map((d) => d.source.adapter.split(" ")[0])).toEqual(["Claude", "DeepSeek", "Qwen"]);
  expect(docs[0].diagnostics.some((d) => d.code === "source-omitted")).toBe(true);
  expect(docs[2].messages[0].role).toBe("unknown");
  expect(
    acquire({
      html: "<user-query>Q</user-query><model-response>A</model-response>",
      text: "",
    }).conversation.messages.map((m) => m.role),
  ).toEqual(["user", "assistant"]);
  expect(
    acquire({ html: "<p>Context here</p>", text: "Context here\n\nextra" }).conversation.messages,
  ).toHaveLength(2);
  expect(
    acquire({ html: "", text: "# header" }, { platform: "Perplexity", kind: "plain" }).conversation
      .messages[0].blocks[0].type,
  ).toBe("paragraph");
});

import { componentGraph } from "../../src/core/graph";
import { renderConversationInto } from "../../src/render/renderConversation";
it("maps source identities and reuses reference targets across turns", () => {
  const c = acquire({
    text: "User: [a](https://example.org)\nAssistant: [b](https://example.org)",
    html: "",
  }).conversation;
  const graph = componentGraph(c);
  const refs = graph.edges.filter((e) => e.type === "references");
  expect(refs).toHaveLength(2);
  expect(refs[0].to).toBe(refs[1].to);
  const ids = new Set(graph.nodes.map((n) => n.id));
  expect(graph.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
});
it("can cancel between DOM batches without later writing stale messages", async () => {
  const c = acquire({
    text: Array.from({ length: 110 }, (_, i) => "User: hello " + i).join("\n"),
    html: "",
  }).conversation;
  const container = document.createElement("article"),
    controller = new AbortController();
  const job = renderConversationInto(container, c, {
    mode: "app",
    locale: "en",
    signal: controller.signal,
  });
  expect(container.children.length).toBeGreaterThan(0);
  expect(container.children.length).toBeLessThan(110);
  controller.abort();
  container.replaceChildren();
  await expect(job).rejects.toThrow();
  expect(container.children).toHaveLength(0);
});

import { exportDOCX } from "../../src/export/exportDocx";
import { conversationToMarkdown } from "../../src/core/serialize/toMarkdown";
import { selectDocument, withImages, directoryArchive } from "../../src/export/material";
it("preserves notes, Word math, merged cells, local media and selection", async () => {
  const c = acquire({
    html: "",
    text: "# One\n\nText[^a] and $\\frac{1}{x^2}$.\n\n[^a]: source\n\n# Two\n\nend",
  }).conversation;
  const a = selectDocument(c, "", 0);
  expect(conversationToMarkdown(a)).toContain("[^a]: source");
  expect(conversationToMarkdown(a)).not.toContain("Two");
  const img = {
    name: "pixel.png",
    mime: "image/png" as const,
    bytes: Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    ),
  };
  const word = new TextDecoder().decode(exportDOCX(withImages(a, [img])));
  for (const token of ["<m:f>", "<m:sSup>", "word/footnotes.xml", "word/media/image1.png"])
    expect(word.includes(token), token).toBe(true);
  const table = acquire({
    html: '<table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>',
    text: "",
  }).conversation;
  expect(new TextDecoder().decode(exportDOCX(table))).toContain('w:vMerge w:val="continue"');
  const zip = await directoryArchive(a, [img], "en");
  expect(new TextDecoder().decode(zip).includes("](assets/images/1.png)")).toBe(true);
});

import { importCEA, exportCEA } from "../../src/export/cea";
import { readZip, storeZip } from "../../src/export/zip";
import { webcrypto } from "node:crypto";
import { vi } from "vitest";
it("validates every archive entry before restoring and never trusts a replacement preview", async () => {
  vi.stubGlobal("crypto", webcrypto);
  try {
    const doc = acquire({ html: "<p>Visible</p><!--private42-->", text: "Visible" }).conversation;
    const bytes = await exportCEA(doc);
    expect(new TextDecoder().decode(bytes)).not.toContain("private42");
    expect((await importCEA(bytes)).raw).toBeNull();
    const full = await exportCEA(doc, {
      includeOriginal: true,
      assets: [{ name: "text", bytes: new TextEncoder().encode("本地"), mime: "text/plain" }],
    });
    const restored = await importCEA(full);
    expect(restored.reparse().conversation.messages).toEqual(doc.messages);
    expect(restored.raw).toEqual(doc.source.raw);
    expect(restored.result.conversation.source.adapter).toEqual(doc.source.adapter);
    const again = await importCEA(await exportCEA(restored.result.conversation));
    expect(again.result.conversation.diagnostics).toEqual(restored.result.conversation.diagnostics);
    expect(restored.assets[0].name).toBe("text");
    const parts = readZip(full);
    parts["preview.html"] = new TextEncoder().encode("<script>throw 1</script>");
    await expect(importCEA(storeZip(parts))).rejects.toThrow(/integrity/);
    for (const i of [8, 18, 38, bytes.length - 5]) {
      const bad = bytes.slice();
      bad[i] ^= 1;
      await expect(importCEA(bad)).rejects.toThrow();
    }
    expect(() => storeZip({ "../path": "unsafe" })).toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});

import { editMessage, mergeDocuments, redact } from "../../src/core/workstation";
import { capturedInput } from "../../src/core/evidence";
it("keeps raw evidence out of redactions and copies, edits a role without rewriting the message", () => {
  const doc = acquire({
    html: "",
    text: "User: person@example.org 12345678901\nAssistant: 42",
  }).conversation;
  const changed = editMessage(doc, 0, "tool", "Test", undefined, 1);
  expect(changed.messages[1].role).toBe("tool");
  expect(changed.messages[1].blocks).toEqual(doc.messages[0].blocks);
  expect(capturedInput(changed)).toEqual(doc.source.raw);
  const clean = redact(changed);
  expect(capturedInput(clean)).toBeNull();
  expect(conversationToJson(clean)).not.toMatch(/example.org|123456789/);
  expect(mergeDocuments([doc, doc], true).messages).toHaveLength(2);
  expect(selectDocument(doc, "2").messages[0].role).toBe("assistant");
});

it("finishes a progressively rendered single reply in order", async () => {
  const doc = acquire({
    text: Array.from({ length: 510 }, (_, i) => "## Part " + i).join("\n\n"),
    html: "",
  }).conversation;
  const container = document.createElement("article");
  const job = renderConversationInto(container, doc, { mode: "app", locale: "en" });
  expect(container.querySelectorAll("h2").length).toBeLessThan(510);
  await job;
  expect(Array.from(container.querySelectorAll("h2"), n => n.textContent)).toEqual(
    Array.from({ length: 510 }, (_, i) => "Part " + i),
  );
});
