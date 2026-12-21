import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Block, Conversation, Inline, Message } from "../src/core/types";
import { resolveHighlightLang, type Highlighter } from "../src/render/highlighter";

export function fixture(name: string): string {
  return readFileSync(resolve(process.cwd(), "tests", "fixtures", name), "utf8");
}

export function collectBlocks(messages: readonly Message[]): Block[] {
  const out: Block[] = [];
  const visit = (blocks: readonly Block[]): void => {
    for (const block of blocks) {
      out.push(block);
      if (block.type === "blockquote") visit(block.blocks);
      else if (block.type === "list") for (const item of block.items) visit(item.blocks);
      else if (block.type === "table") {
        for (const row of block.rows) for (const cell of row.cells) visit(cell.blocks);
      }
    }
  };
  for (const message of messages) visit(message.blocks);
  return out;
}

export function collectInlines(messages: readonly Message[]): Inline[] {
  const out: Inline[] = [];
  const visitInlines = (inlines: readonly Inline[]): void => {
    for (const inline of inlines) {
      out.push(inline);
      if ("children" in inline && Array.isArray(inline.children)) {
        visitInlines(inline.children);
      }
    }
  };
  for (const block of collectBlocks(messages)) {
    if (block.type === "paragraph" || block.type === "heading") visitInlines(block.children);
  }
  return out;
}

export function inlineText(inlines: readonly Inline[]): string {
  let out = "";
  for (const node of inlines) {
    if (node.type === "text" || node.type === "inlineCode") out += node.value;
    else if (node.type === "math") out += `$${node.tex}$`;
    else if (node.type === "image") out += `[image:${node.alt}]`;
    else if (node.type === "attachment") out += `[attachment:${node.name}]`;
    else if (node.type === "break") out += "\n";
    else if ("children" in node) out += inlineText(node.children);
  }
  return out;
}

export function diagnosticCodes(conversation: Conversation): string[] {
  return conversation.diagnostics.map((item) => item.code);
}

export function createFakeHighlighter(): Highlighter {
  const escapeHtml = (value: string): string =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {
    supports: (lang) => resolveHighlightLang(lang) !== null,
    prepare: async () => true,
    highlight: (code, lang) =>
      resolveHighlightLang(lang) === null
        ? null
        : `<pre class="shiki" data-language="${lang}"><code>${code
            .split("\n")
            .map((line) => `<span class="line">${escapeHtml(line)}</span>`)
            .join("\n")}</code></pre>`,
  };
}

export const fakeMermaidRenderer = async (
  code: string,
): Promise<{ ok: true; svg: string } | { ok: false; error: string }> => {
  if (code.includes("INVALID_MERMAID")) return { ok: false, error: "synthetic parse error" };
  return {
    ok: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" role="img"><script>window.__mermaidPwned=true</script><rect width="100" height="40" fill="#eef"/><text x="5" y="25">diagram</text></svg>`,
  };
};
