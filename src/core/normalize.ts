import type { DiagnosticsCollector } from "./diagnostics";
import { inlineToPlainText } from "./ir";
import { InputLimitError, LIMITS } from "./limits";
import { classifyImageSrc, normalizeLang, sanitizeHref } from "./sanitize";
import type { Block, Inline, Message, TableCell, TableRow } from "./types";
import type { ParsedMessage } from "./adapters/types";

interface Counters {
  spaces:number; edges:number; interactions:number;
  blocks: number;
  math: number;
  mermaid: number;
  highlightChars: number;
}

export function normalizeMessages(
  parsed: readonly ParsedMessage[],
  diagnostics: DiagnosticsCollector,
): Message[] {
  if (parsed.length > LIMITS.maxMessages) {
    throw new InputLimitError(
      "too-many-messages",
      `Message count exceeds the limit of ${LIMITS.maxMessages}.`,
    );
  }
  const counters: Counters = { spaces:0,edges:0,interactions:0,blocks: 0, math: 0, mermaid: 0, highlightChars: 0 };
  const messages: Message[] = [];
  for (const item of parsed) {
    const blocks = normalizeBlocks(item.blocks, diagnostics, counters, 0);
    if (!blocks.length) continue;
    const id = `m${messages.length + 1}`;
    messages.push({
      id,
      role: item.role,
      ...(item.roleLabel ? { roleLabel: item.roleLabel } : {}),
      blocks,
    });
  }
  if (!messages.length) {
    throw new InputLimitError("empty-content", "No renderable content was found in the clipboard.");
  }
  return messages;
}

function countBlock(counters: Counters): void {
  counters.blocks += 1;
  if (counters.blocks > LIMITS.maxBlocks) {
    throw new InputLimitError(
      "too-many-blocks",
      `Document structure exceeds the limit of ${LIMITS.maxBlocks} blocks.`,
    );
  }
}

function normalizeBlocks(
  blocks: readonly Block[],
  diagnostics: DiagnosticsCollector,
  counters: Counters,
  depth: number,
): Block[] {
  if (depth > LIMITS.maxNestingDepth) {
    const text = flattenBlocksToText(blocks);
    diagnostics.warn("nesting-limit", "内容嵌套层级过深，超出部分已降级为纯文本。");
    if (!text) return [];
    countBlock(counters);
    return [{ type: "paragraph", children: [{ type: "text", value: text }] }];
  }
  const out: Block[] = [];
  for (const block of blocks) {
    const normalized = normalizeBlock(block, diagnostics, counters, depth);
    if (normalized) out.push(normalized);
  }
  return out;
}

function flattenBlocksToText(blocks: readonly Block[]): string {
  const parts: string[] = [];
  const visit = (list: readonly Block[]): void => {
    for (const block of list) {
      if (block.type === "paragraph" || block.type === "heading") {
        parts.push(inlineToPlainText(block.children));
      } else if (block.type === "list") {
        for (const item of block.items) visit(item.blocks);
      } else if (block.type === "blockquote" || block.type === "semantic") {
        visit(block.blocks);
      } else if (block.type === "table") {
        for (const row of block.rows) {
          for (const cell of row.cells) visit(cell.blocks);
        }
      } else if (block.type === "code" || block.type === "math" || block.type === "mermaid") {
        parts.push(block.type === "math" ? block.tex : block.code);
      }
    }
  };
  visit(blocks);
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function normalizeBlock(
  block: Block,
  diagnostics: DiagnosticsCollector,
  counters: Counters,
  depth: number,
): Block | null {
  switch (block.type) {
    case "paragraph": {
      const children = trimInlineEdges(normalizeInlines(block.children, diagnostics, counters));
      if (!children.length) return null;
      countBlock(counters);
      return { type: "paragraph", children };
    }
    case "heading": {
      const children = trimInlineEdges(normalizeInlines(block.children, diagnostics, counters));
      if (!children.length) return null;
      const level = Math.min(6, Math.max(1, Math.round(block.level))) as 1 | 2 | 3 | 4 | 5 | 6;
      countBlock(counters);
      return { type: "heading", level, children };
    }
    case "list": {
      const items = [];
      for (const item of block.items) {
        const blocks = normalizeBlocks(item.blocks, diagnostics, counters, depth + 1);
        const checked = item.checked === true ? true : item.checked === false ? false : null;
        if (!blocks.length && checked === null) continue;
        items.push({ checked, blocks });
      }
      if (!items.length) return null;
      countBlock(counters);
      return {
        type: "list",
        ordered: block.ordered,
        start: Number.isFinite(block.start) && block.start > 0 ? block.start : 1,
        tight: block.tight,
        items,
      };
    }
    case "semantic": {
      if(block.layout&&(depth>24||++counters.spaces>2048||(block.layout.arrow&&++counters.edges>512)))throw new InputLimitError("layout-limit","Too many layout nodes, levels or connectors / 空间结构超限");
      if(block.interaction&&++counters.interactions>32)throw new InputLimitError("interaction-limit","Too many interactions / 交互数量超限");
      const blocks = normalizeBlocks(block.blocks, diagnostics, counters, depth + 1);
      countBlock(counters);
      return { ...block, blocks };
    }
    case "blockquote": {
      const blocks = normalizeBlocks(block.blocks, diagnostics, counters, depth + 1);
      if (!blocks.length) return null;
      countBlock(counters);
      return { type: "blockquote", blocks,...(block.footnote?{footnote:block.footnote}:{}) };
    }
    case "code": {
      const code = block.code.replace(/\r\n?/g, "\n");
      const lang = normalizeLang(block.lang);
      if (!code.trim()) return null;
      if (lang === "mermaid" || lang === "mmd") {
        if (counters.mermaid < LIMITS.maxMermaidDiagrams && code.length <= LIMITS.maxMermaidChars) {
          counters.mermaid += 1;
          countBlock(counters);
          return { type: "mermaid", code };
        }
        diagnostics.warn(
          "mermaid-limit",
          "Mermaid 图表数量或体积超过上限，已保留为普通代码块，未尝试渲染。",
          `${code.length} chars`,
        );
        countBlock(counters);
        return { type: "code", lang: "mermaid", code, highlight: false };
      }
      let highlight = true;
      if (
        code.length > LIMITS.maxHighlightBlockChars ||
        counters.highlightChars + code.length > LIMITS.maxHighlightTotalChars
      ) {
        highlight = false;
        diagnostics.warn(
          "highlight-skipped",
          "代码块体积较大，已跳过语法高亮并完整保留原始代码。",
          `${lang ?? "plain"} · ${code.length} chars`,
        );
      } else {
        counters.highlightChars += code.length;
      }
      countBlock(counters);
      return {
        type: "code",
        ...(lang ? { lang } : {}),
        ...(block.title ? { title: block.title } : {}),
        code,
        highlight,
      };
    }
    case "math": {
      const tex = block.tex.trim();
      if (!tex) return null;
      counters.math += 1;
      let fallback = false;
      if (counters.math > LIMITS.maxMathFormulas || tex.length > LIMITS.maxMathChars) {
        fallback = true;
        diagnostics.warn(
          "math-fallback",
          "公式数量或长度超过渲染上限，已保留 LaTeX 源码，不渲染该公式。",
          tex.slice(0, 80),
        );
      }
      countBlock(counters);
      return { type: "math", tex, ...(fallback ? { fallback: true } : {}) };
    }
    case "table": {
      const rows: TableRow[] = [];
      for (const row of block.rows) {
        const cells: TableCell[] = [];
        for (const cell of row.cells) {
          cells.push({
            header: cell.header,
            align: normalizeAlign(cell.align),
            ...(cell.colspan && cell.colspan > 1
              ? { colspan: Math.min(LIMITS.maxColspan, Math.round(cell.colspan)) }
              : {}),
            ...(cell.rowspan && cell.rowspan > 1
              ? { rowspan: Math.min(LIMITS.maxRowspan, Math.round(cell.rowspan)) }
              : {}),
            blocks: normalizeBlocks(cell.blocks, diagnostics, counters, depth + 1),
          });
        }
        if (!cells.length) continue;
        rows.push({ header: row.header, cells });
      }
      if (!rows.length) return null;
      countBlock(counters);
      return {
        type: "table",
        align: (block.align ?? []).map((value) => normalizeAlign(value)),
        rows,
      };
    }
    case "thematicBreak":
      countBlock(counters);
      return { type: "thematicBreak" };
    case "mermaid": {
      const code = block.code.replace(/\r\n?/g, "\n");
      if (!code.trim()) return null;
      if (counters.mermaid >= LIMITS.maxMermaidDiagrams || code.length > LIMITS.maxMermaidChars) {
        diagnostics.warn(
          "mermaid-limit",
          "Mermaid 图表数量或体积超过上限，已保留为普通代码块，未尝试渲染。",
          `${code.length} chars`,
        );
        countBlock(counters);
        return { type: "code", lang: "mermaid", code, highlight: false };
      }
      counters.mermaid += 1;
      countBlock(counters);
      return { type: "mermaid", code };
    }
  }
}

function normalizeAlign(value: TableCell["align"]): TableCell["align"] {
  return value === "left" || value === "center" || value === "right" ? value : null;
}

function normalizeInlines(
  inlines: readonly Inline[],
  diagnostics: DiagnosticsCollector,
  counters: Counters,
): Inline[] {
  const out: Inline[] = [];
  for (const node of inlines) {
    switch (node.type) {
      case "text": {
        if (!node.value) break;
        out.push({ type: "text", value: node.value });
        break;
      }
      case "inlineCode": {
        if (node.value) out.push({ type: "inlineCode", value: node.value });
        break;
      }
      case "break": {
        out.push({ type: "break" });
        break;
      }
      case "math": {
        const tex = node.tex.trim();
        if (!tex) break;
        counters.math += 1;
        const fallback =
          counters.math > LIMITS.maxMathFormulas || tex.length > LIMITS.maxMathChars;
        if (fallback) {
          diagnostics.warn(
            "math-fallback",
            "公式数量或长度超过渲染上限，已保留 LaTeX 源码，不渲染该公式。",
            tex.slice(0, 80),
          );
        }
        out.push({ type: "math", tex, ...(fallback ? { fallback: true } : {}) });
        break;
      }
      case "image": {
        let kind = node.kind;
        let src = node.src;
        if (kind === "remote") {
          const safe = sanitizeHref(src);
          if (safe && /^https?:\/\//i.test(safe)) src = safe;
          else {
            kind = "blocked";
            src = "";
            diagnostics.warn("image-blocked", "图片地址无效，已替换为占位符（不加载、不嵌入）。");
          }
        } else if (kind === "data") {
          if (classifyImageSrc(src).kind !== "data") {
            diagnostics.warn("image-blocked","无效或超限的内嵌图片。");
            kind = "blocked";
            src = "";
          }
        } else {
          src = "";
        }
        out.push({
          type: "image",
          src,
          alt: node.alt.replace(/\s+/g, " ").trim(),
          ...(node.title ? { title: node.title } : {}),
          kind,
        });
        break;
      }
      case "attachment": {
        let available = node.available;
        let href = node.href;
        if (available) {
          const safe = href ? sanitizeHref(href) : null;
          if (safe && /^https?:\/\//i.test(safe)) href = safe;
          else {
            available = false;
            href = undefined;
            diagnostics.warn(
              "attachment-link-unavailable",
              "附件链接无法安全解析，已保留附件名称，未虚构内容。",
              node.name,
            );
          }
        } else {
          href = undefined;
        }
        out.push({
          type: "attachment",
          name: node.name.replace(/\s+/g, " ").trim() || "attachment",
          ...(available && href ? { href } : {}),
          available,
        });
        break;
      }
      case "link": {
        const safe = sanitizeHref(node.href);
        if (!safe) {
          diagnostics.warn(
            "link-blocked",
            "已移除不安全的链接协议，只保留链接文字。",
            node.href.slice(0, 80),
          );
          out.push(...normalizeInlines(node.children, diagnostics, counters));
          break;
        }
        const children = normalizeInlines(node.children, diagnostics, counters);
        out.push({
          type: "link",
          href: safe,
          ...(node.title ? { title: node.title } : {}),
          children: children.length ? children : [{ type: "text", value: safe }],
        });
        break;
      }
      case "strong":
      case "emphasis":
      case "delete":
      case "sub":
      case "sup":
      case "mark":
      case "kbd": {
        const children = normalizeInlines(node.children, diagnostics, counters);
        if (!children.length) break;
        if (node.type === "strong") out.push({ type: "strong", children });
        else if (node.type === "emphasis") out.push({ type: "emphasis", children, ...(node.citation ? {citation:true as const}: {}) });
        else if (node.type === "delete") out.push({ type: "delete", children });
        else if (node.type === "sub") out.push({ type: "sub", children });
        else if (node.type === "sup") out.push({ type: "sup", children,...(node.footnote?{footnote:node.footnote}:{}) });
        else if (node.type === "mark") out.push({ type: "mark", children });
        else out.push({ type: "kbd", children });
        break;
      }
    }
  }
  return mergeAdjacentText(out);
}

function mergeAdjacentText(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of inlines) {
    if (node.type === "text") {
      if (!node.value) continue;
      const prev = out[out.length - 1];
      if (prev?.type === "text") prev.value += node.value;
      else out.push({ type: "text", value: node.value });
    } else {
      out.push(node);
    }
  }
  return out;
}

function trimInlineEdges(inlines: Inline[]): Inline[] {
  while (inlines.length && inlines[0].type === "break") inlines.shift();
  while (inlines.length && inlines[inlines.length - 1].type === "break") inlines.pop();
  const first = inlines[0];
  if (first?.type === "text") {
    first.value = first.value.replace(/^\s+/, "");
    if (!first.value) inlines.shift();
  }
  const last = inlines[inlines.length - 1];
  if (last?.type === "text") {
    last.value = last.value.replace(/\s+$/, "");
    if (!last.value) inlines.pop();
  }
  return mergeAdjacentText(inlines);
}
