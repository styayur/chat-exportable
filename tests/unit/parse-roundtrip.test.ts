import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import {
  conversationToMarkdown,
  messageToMarkdown,
} from "../../src/core/serialize/toMarkdown";
import {
  buildConversationExport,
  conversationToJson,
  parseConversationJson,
} from "../../src/core/serialize/toJson";
import type { AttachmentInline, ImageInline } from "../../src/core/types";
import {
  collectBlocks,
  collectInlines,
  diagnosticCodes,
  fixture,
  inlineText,
} from "../helpers";

describe("Markdown transport fixture (synthetic)", () => {
  const md = fixture("markdown-transport.md");
  const { conversation } = buildConversation({ html: "", text: md });

  it("detects markdown and parses structured blocks", () => {
    expect(conversation.source.format).toBe("markdown");
    expect(conversation.source.adapter).toBe("markdown");
    expect(conversation.messages).toHaveLength(1);
    const blocks = collectBlocks(conversation.messages);
    const types = blocks.map((b) => b.type);
    expect(types).toEqual(
      expect.arrayContaining([
        "heading",
        "paragraph",
        "blockquote",
        "list",
        "table",
        "thematicBreak",
        "code",
        "math",
        "mermaid",
      ]),
    );
    // heading H1 + H2
    expect(blocks.filter((b) => b.type === "heading").map((b) => (b.type === "heading" ? b.level : 0))).toEqual(
      [1, 2],
    );
  });

  it("parses inline formatting, math and sanitizes raw HTML", () => {
    const inlines = collectInlines(conversation.messages);
    expect(inlines.some((i) => i.type === "strong")).toBe(true);
    expect(inlines.some((i) => i.type === "emphasis")).toBe(true);
    expect(inlines.some((i) => i.type === "delete")).toBe(true);
    expect(inlines.some((i) => i.type === "inlineCode")).toBe(true);
    expect(inlines.some((i) => i.type === "mark")).toBe(true);
    expect(inlines.some((i) => i.type === "kbd")).toBe(true);
    expect(inlines.some((i) => i.type === "math" && i.tex.includes("a^2 + b^2"))).toBe(true);
    const text = inlines
      .filter((i) => i.type === "text")
      .map((i) => (i.type === "text" ? i.value : ""))
      .join("\n");
    expect(text).not.toContain("__mdPwned");
  });

  it("keeps safe links, drops javascript: links and preserves the label", () => {
    const inlines = collectInlines(conversation.messages);
    const links = inlines.filter((i) => i.type === "link");
    expect(links).toHaveLength(1);
    expect(links[0].href).toBe("https://example.com/");
    const safeLabel = inlineText(links[0].children);
    expect(safeLabel).toBe("安全链接");
    const allText = inlines
      .filter((i) => i.type === "text")
      .map((i) => (i.type === "text" ? i.value : ""))
      .join("");
    expect(allText).toContain("危险链接");
    expect(diagnosticCodes(conversation)).toContain("link-blocked");
  });

  it("preserves task states, nested lists and ordered list start", () => {
    const blocks = collectBlocks(conversation.messages);
    const taskList = blocks.find((b) => b.type === "list" && b.ordered === false);
    expect(taskList?.type === "list" && taskList.items.map((i) => i.checked)).toEqual([true, false]);
    const nested =
      taskList?.type === "list"
        ? taskList.items[1].blocks.find((b) => b.type === "list")
        : undefined;
    expect(nested?.type === "list" && nested.items.length).toBe(2);
    const ordered = blocks.find((b) => b.type === "list" && b.ordered === true);
    expect(ordered?.type === "list" && ordered.start).toBe(3);
  });

  it("parses GFM table alignment and code fences", () => {
    const blocks = collectBlocks(conversation.messages);
    const table = blocks.find((b) => b.type === "table");
    if (table?.type !== "table") throw new Error("expected table");
    expect(table.align).toEqual(["left", "center", "right"]);
    expect(table.rows).toHaveLength(3);
    const codeBlocks = blocks.filter((b) => b.type === "code");
    const ts = codeBlocks.find((b) => b.type === "code" && b.lang === "typescript");
    expect(ts?.type === "code" && ts.code).toContain("export function add");
    const plainFence = codeBlocks.find((b) => b.type === "code" && !b.lang);
    expect(plainFence?.type === "code" && plainFence.code).toBe("plain code without language");
    const mermaid = blocks.find((b) => b.type === "mermaid");
    expect(mermaid?.type === "mermaid" && mermaid.code).toContain("graph TD");
  });

  it("classifies images and attachments", () => {
    const inlines = collectInlines(conversation.messages);
    const images = inlines.filter((i): i is ImageInline => i.type === "image");
    expect(images.find((i) => i.alt === "远程图")).toMatchObject({
      kind: "remote",
      src: "https://example.com/image.png",
      title: "远程图标题",
    });
    expect(images.find((i) => i.alt === "内嵌像素")?.kind).toBe("data");
    const attachment = inlines.find((i): i is AttachmentInline => i.type === "attachment");
    expect(attachment).toMatchObject({ name: "notes.txt", available: false });
    expect(diagnosticCodes(conversation)).toContain("attachment-link-unavailable");
  });

  it("parses display math block", () => {
    const blocks = collectBlocks(conversation.messages);
    const math = blocks.find((b) => b.type === "math");
    expect(math?.type === "math" && math.tex).toContain("\\int_0^1 x^2");
  });
});

describe("Markdown preprocessing edge cases", () => {
  it("handles currency pairs without treating them as math", () => {
    const { conversation } = buildConversation({
      html: "",
      text: "The price is $5 to $10 today and $20 tomorrow.",
    });
    expect(collectInlines(conversation.messages).some((i) => i.type === "math")).toBe(false);
    expect(conversationToMarkdown(conversation)).toContain("$5 to $10");
  });

  it("supports bracket math and LaTeX environments", () => {
    const { conversation } = buildConversation({
      html: "",
      text: "Inline \\(a + b\\) text.\n\n\\begin{align}\nx &= 1 \\\\\ny &= 2\n\\end{align}",
    });
    const inlines = collectInlines(conversation.messages);
    expect(inlines.some((i) => i.type === "math" && i.tex === "a + b")).toBe(true);
    const math = collectBlocks(conversation.messages).find((b) => b.type === "math");
    expect(math?.type === "math" && math.tex).toContain("\\begin{align}");
  });

  it("does not parse math inside fenced code", () => {
    const { conversation } = buildConversation({
      html: "",
      text: "```sh\necho $HOME and $PATH\n```\n",
    });
    expect(collectInlines(conversation.messages).some((i) => i.type === "math")).toBe(false);
    const code = conversation.messages[0].blocks.find((b) => b.type === "code");
    expect(code?.type === "code" && code.code).toBe("echo $HOME and $PATH");
  });
});

describe("Plain dialogue fixture (synthetic)", () => {
  const text = fixture("dialogue-zh.txt");
  const { conversation } = buildConversation({ html: "", text });

  it("identifies explicit roles and preserves preamble", () => {
    expect(conversation.source.format).toBe("plain");
    expect(conversation.source.adapter).toBe("plain-dialogue");
    expect(conversation.messages.map((m) => m.role)).toEqual([
      "unknown",
      "user",
      "assistant",
      "system",
      "user",
      "assistant",
    ]);
    expect(conversationToMarkdown(conversation)).toContain("没有角色标记的前言");
  });

  it("keeps pseudo role markers inside code fences in the same message", () => {
    const assistant = conversation.messages[2];
    const code = assistant.blocks.find((b) => b.type === "code");
    expect(code?.type === "code" && code.code).toContain("你说：围栏内的伪标记不应被当成新消息");
    const inlines = collectInlines(conversation.messages);
    expect(inlines.some((i) => i.type === "math" && i.tex === "O(n)")).toBe(true);
    const links = inlines.filter((i) => i.type === "link");
    expect(links[0]?.href).toBe("https://example.com/");
  });

  it("does not infer roles for unmarked plain text", () => {
    const plain = buildConversation({ html: "", text: "第一段。\n第二行。\n\n第二段。" });
    expect(plain.conversation.source.adapter).toBe("plain-text");
    expect(plain.conversation.messages).toHaveLength(1);
    expect(plain.conversation.messages[0].role).toBe("unknown");
    const para = plain.conversation.messages[0].blocks[0];
    expect(para.type).toBe("paragraph");
    expect(para.type === "paragraph" && inlineText(para.children)).toBe("第一段。\n第二行。");
  });
});

describe("JSON serialization and round-trip", () => {
  const { conversation } = buildConversation({ html: fixture("chatgpt-mixed.html"), text: "" });

  it("produces valid JSON export without raw clipboard content", () => {
    const json = conversationToJson(conversation);
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe("chat-exportable/conversation");
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.conversation.messages.length).toBe(conversation.messages.length);
    expect(json).not.toContain("__pwned");
    expect(json).not.toContain("raw");
  });

  it("round-trips through JSON import with equivalent messages and stats", () => {
    const json = conversationToJson(conversation);
    const imported = buildConversation({ html: "", text: json });
    expect(imported.conversation.source.format).toBe("conversation-json");
    expect(diagnosticCodes(imported.conversation)).toContain("json-imported");
    expect(imported.conversation.messages).toEqual(conversation.messages);
    expect(imported.conversation.stats).toEqual(conversation.stats);
    expect(imported.conversation.title).toBe(conversation.title);
  });

  it("rejects malformed JSON with clear errors", () => {
    expect(() => parseConversationJson("not json")).toThrow(/Invalid conversation JSON/);
    expect(() =>
      parseConversationJson(JSON.stringify({ format: "chat-exportable/conversation", schemaVersion: 5 })),
    ).toThrow(/schemaVersion/);
    expect(() =>
      parseConversationJson(
        JSON.stringify({
          format: "chat-exportable/conversation",
          schemaVersion: 1,
          exportedAt: "x",
          conversation: { irVersion: 1, source: { format: "evil" } },
        }),
      ),
    ).toThrow(/known source format/);
  });

  it("drops dangerous hrefs during JSON validation round-trip", () => {
    const exported = buildConversationExport(conversation);
    const tampered = JSON.parse(JSON.stringify(exported));
    const firstParagraph = tampered.conversation.messages[0].blocks[0];
    firstParagraph.children = [
      { type: "link", href: "javascript:alert(1)", children: [{ type: "text", value: "x" }] },
    ];
    const imported = buildConversation({ html: "", text: JSON.stringify(tampered) });
    const links = collectInlines(imported.conversation.messages).filter((i) => i.type === "link");
    expect(links.some((link) => /^javascript:/i.test(link.href))).toBe(false);
    expect(links.filter((link) => link.href === "https://example.com/paper")).toHaveLength(1);
    expect(diagnosticCodes(imported.conversation)).toContain("link-blocked");
  });
});

describe("Markdown serialization", () => {
  it("emits role sections, math, code fences, tables and image/attachment placeholders", () => {
    const { conversation } = buildConversation({ html: fixture("chatgpt-mixed.html"), text: "" });
    const md = conversationToMarkdown(conversation, { locale: "zh" });
    expect(md).toContain("**用户**");
    expect(md).toContain("**助手**");
    expect(md).toContain("```python");
    expect(md).toContain("$$");
    expect(md).toContain("| 方法 |");
    expect(md).toContain("![损失曲线](https://example.com/plot.png)");
    expect(md).toContain("`report.pdf`");
    expect(md).not.toContain("unavailable outside the original platform");
    expect(md).not.toContain("sandbox:");
    expect(diagnosticCodes(conversation)).toContain("attachment-link-unavailable");
    expect(md).not.toMatch(/javascript:/i);
  });

  it("round-trips serialized Markdown back into a parseable conversation", () => {
    const { conversation } = buildConversation({ html: fixture("chatgpt-mixed.html"), text: "" });
    const md = conversationToMarkdown(conversation, { locale: "en" });
    const reparsed = buildConversation({ html: "", text: md });
    const blocks = collectBlocks(reparsed.conversation.messages);
    expect(blocks.some((b) => b.type === "heading")).toBe(true);
    expect(blocks.some((b) => b.type === "code" && b.lang === "python")).toBe(true);
    expect(blocks.some((b) => b.type === "table")).toBe(true);
    expect(blocks.some((b) => b.type === "math")).toBe(true);
    expect(reparsed.conversation.messages.length).toBe(1);
  });

  it("single-message markdown includes role heading and content", () => {
    const { conversation } = buildConversation({ html: "", text: "## Hi\n\n- a\n- b" });
    const message = conversation.messages[0];
    const md = messageToMarkdown(message);
    expect(md).toContain("**Unlabeled**");
    expect(md).toContain("- a");
  });
});
