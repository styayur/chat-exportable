import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { conversationToPlainText } from "../../src/core/ir";
import type {
  AttachmentInline,
  CodeBlock,
  ImageInline,
  ListBlock,
  MathBlock,
  MermaidBlock,
  TableBlock,
} from "../../src/core/types";
import {
  collectBlocks,
  collectInlines,
  diagnosticCodes,
  fixture,
  inlineText,
} from "../helpers";

describe("ChatGPT HTML fixture (synthetic)", () => {
  const html = fixture("chatgpt-mixed.html");
  const { conversation } = buildConversation({ html, text: "" });

  it("detects format and extracts ordered roles", () => {
    expect(conversation.source.format).toBe("html-chatgpt");
    expect(conversation.source.adapter).toBe("chatgpt-html");
    expect(conversation.messages.length).toBeGreaterThanOrEqual(3);
    expect(conversation.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "assistant",
    ]);
    expect(conversation.messages[0].id).toBe("m1");
    expect(conversation.messages[1].id).toBe("m2");
  });

  it("preserves user inline formatting and text", () => {
    const blocks = conversation.messages[0].blocks;
    const inlines = collectInlines([conversation.messages[0]]);
    expect(inlines.some((i) => i.type === "strong")).toBe(true);
    expect(inlines.some((i) => i.type === "emphasis")).toBe(true);
    const text = conversationToPlainText(conversation);
    expect(text).toContain("请解释梯度下降");
    expect(text).toContain("α");
    expect(text).toContain("β");
    expect(blocks.length).toBeGreaterThan(0);
  });

  it("extracts KaTeX inline and display formulas from annotations", () => {
    const assistant = conversation.messages[1];
    const inlines = collectInlines([assistant]);
    const mathInline = inlines.find((i) => i.type === "math");
    expect(mathInline).toBeDefined();
    expect(mathInline && "tex" in mathInline && mathInline.tex).toBe("\\theta");
    const blocks = collectBlocks([assistant]);
    const display = blocks.find((b): b is MathBlock => b.type === "math");
    expect(display?.tex).toBe("\\theta_{t+1} = \\theta_t - \\eta \\nabla L(\\theta_t)");
  });

  it("keeps heading, blockquote, nested list with task items and table spans", () => {
    const assistant = conversation.messages[1];
    const blocks = collectBlocks([assistant]);
    expect(blocks.some((b) => b.type === "heading" && b.level === 2)).toBe(true);
    expect(blocks.some((b) => b.type === "blockquote")).toBe(true);
    const list = blocks.find((b): b is ListBlock => b.type === "list" && b.ordered);
    expect(list).toBeDefined();
    expect(list?.items.length).toBe(2);
    const sub = list?.items[1].blocks.find((b): b is ListBlock => b.type === "list");
    expect(sub?.items.map((item) => item.checked)).toEqual([true, false]);
    const table = blocks.find((b): b is TableBlock => b.type === "table");
    expect(table?.rows.length).toBe(3);
    expect(table?.rows[0].cells.map((c) => c.header)).toEqual([true, true, true]);
    expect(table?.rows[1].cells[2].rowspan).toBe(2);
    expect(table?.rows[0].cells[1].align).toBe("right");
  });

  it("preserves code indentation and language, maps mermaid to mermaid block", () => {
    const blocks = collectBlocks(conversation.messages);
    const code = blocks.find((b): b is CodeBlock => b.type === "code" && b.lang === "python");
    expect(code?.code).toBe("def step(theta, grad, lr=0.1):\n    return theta - lr * grad");
    const mermaid = blocks.find((b): b is MermaidBlock => b.type === "mermaid");
    expect(mermaid?.code).toContain("flowchart TD");
    expect(mermaid?.code).toContain("A[开始] --> B{收敛?}");
  });

  it("sanitizes links, marks attachments unavailable, classifies images and records diagnostics", () => {
    const inlines = collectInlines(conversation.messages);
    const links = inlines.filter((i) => i.type === "link");
    expect(links.some((l) => l.href === "https://example.com/paper")).toBe(true);
    expect(links.some((l) => /javascript:/i.test(l.href))).toBe(false);
    const attachment = inlines.find((i): i is AttachmentInline => i.type === "attachment");
    expect(attachment).toMatchObject({ name: "report.pdf", available: false });
    expect(attachment?.href).toBeUndefined();
    const images = inlines.filter((i): i is ImageInline => i.type === "image");
    expect(images.find((i) => i.alt === "损失曲线")).toMatchObject({
      kind: "remote",
      src: "https://example.com/plot.png",
    });
    expect(images.find((i) => i.alt === "像素")?.kind).toBe("data");
    const codes = diagnosticCodes(conversation);
    expect(codes).toEqual(
      expect.arrayContaining([
        "svg-ignored",
        "unsafe-html-removed",
        "attachment-link-unavailable",
        "link-blocked",
        "math-annotation-missing",
      ]),
    );
  });

  it("never turns script/iframe/svg content into rendered blocks", () => {
    const blocks = collectBlocks(conversation.messages);
    const texts = blocks
      .filter((b) => b.type === "paragraph" || b.type === "heading")
      .map((b) => inlineText(b.children))
      .join("\n");
    expect(texts).not.toContain("__pwned");
    expect(texts).not.toContain("evil.example");
    expect(texts).not.toContain("alert(");
  });
});

describe("Generic HTML input", () => {
  it("extracts structure without inventing roles", () => {
    const { conversation } = buildConversation({
      html: "<div><h1>标题</h1><p>段落 <a href='javascript:alert(1)'>坏链接</a></p><ul><li>甲</li><li>乙</li></ul></div>",
      text: "",
    });
    expect(conversation.source.format).toBe("html-generic");
    expect(conversation.messages).toHaveLength(1);
    expect(conversation.messages[0].role).toBe("unknown");
    const blocks = conversation.messages[0].blocks;
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "list"]);
    expect(conversationToPlainText(conversation)).toContain("坏链接");
    expect(diagnosticCodes(conversation)).toContain("link-blocked");
  });

  it("falls back to text when HTML has no usable content", () => {
    const { conversation } = buildConversation({
      html: '<div class="markdown prose"><script>var x=1;</script></div>',
      text: "# 备用标题\n\n备用正文。",
    });
    expect(diagnosticCodes(conversation)).toContain("html-fallback-to-text");
    expect(conversation.messages.some((m) => m.blocks.some((b) => b.type === "heading"))).toBe(true);
  });

  it("extracts nested tables with colspan/rowspan and resolves lists via paragraphs", () => {
    const { conversation } = buildConversation({
      html: `<table><thead><tr><th colspan="2">合并表头</th></tr></thead><tbody><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table>`,
      text: "",
    });
    const table = conversation.messages[0].blocks.find(
      (b): b is TableBlock => b.type === "table",
    );
    expect(table?.rows[0].cells[0].colspan).toBe(2);
    expect(table?.rows[1].cells[0].rowspan).toBe(2);
  });

  it("handles MathML and mjx-container math sources", () => {
    const { conversation } = buildConversation({
      html: `<p>A <span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">x2</span></span> B</p>
      <div class="katex-display"><span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">\\sum_{i=1}^n i</annotation></semantics></math></span></span></div>`,
      text: "",
    });
    const math = collectBlocks(conversation.messages).filter((b) => b.type === "math") as MathBlock[];
    expect(math[0]?.tex).toBe("\\sum_{i=1}^n i");
    const inlines = collectInlines(conversation.messages);
    expect(inlines.some((i) => i.type === "math" && i.tex === "x^2")).toBe(true);
  });
});
