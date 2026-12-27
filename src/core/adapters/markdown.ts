import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import type { DiagnosticsCollector } from "../diagnostics";
import { isCjk } from "../ir";
import { LIMITS } from "../limits";
import { normalizeLang, stripControlChars, stripZeroWidth } from "../sanitize";
import type { Align, Block, Inline, ListItem, TableCell, TableRow } from "../types";
import {
  blocksFromHtmlFragment,
  createHtmlState,
  imageFromParts,
  inlineFromHtmlFragment,
  linkFromParts,
  type HtmlConvertState,
} from "./html";
import { group } from "../recovery";
import { preprocessMarkdownMath } from "./markdownMath";

interface MdNode {
  type: string;
  value?: string;
  url?: string;
  title?: string | null;
  alt?: string | null;
  lang?: string | null;
  meta?: string | null;
  identifier?: string;
  label?: string | null;
  ordered?: boolean | null;
  start?: number | null;
  spread?: boolean | null;
  checked?: boolean | null;
  depth?: number;
  align?: (Align | "left" | "right" | "center" | null)[] | null;
  children?: MdNode[];
}

interface MdDefinition {
  url: string;
  title?: string;
}

export interface MarkdownContext {
  diagnostics: DiagnosticsCollector;
  definitions: Map<string, MdDefinition>;
  htmlState: HtmlConvertState;
}

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

function collectDefinitions(nodes: MdNode[], definitions: Map<string, MdDefinition>): void {
  for (const node of nodes) {
    if (node.type === "definition" && node.identifier) {
      definitions.set(node.identifier, {
        url: node.url ?? "",
        ...(node.title ? { title: node.title } : {}),
      });
    }
  }
}

export function createMarkdownContext(
  diagnostics: DiagnosticsCollector,
  htmlState?: HtmlConvertState,
): MarkdownContext {
  return {
    diagnostics,
    definitions: new Map(),
    htmlState: htmlState ?? createHtmlState(diagnostics, document),
  };
}

export function markdownToBlocks(source: string, context: MarkdownContext, depth = 0): Block[] {
  const labels = new Map<string, Block>();
  if (/\\\\[[(]/.test(source))
    context.diagnostics.info(
      "math-transport",
      "发现双重转义候选，仅处理代码以外的成对公式分隔符。",
    );

  let prepared = preprocessMarkdownMath(source);
  if (prepared.includes("chatgpt-mermaid-")) {
    let fence = "";
    const prefix = "CEdiagram" + prepared.length + "x";
    const collision = source.includes(prefix);
    prepared = prepared
      .split("\n")
      .map((line, index) => {
        const marker = /^ {0,3}([~]{3,}|[\x60]{3,})/.exec(line)?.[1];
        if (marker) {
          if (!fence) fence = marker;
          else if (marker.startsWith(fence) && line.trim() === marker) fence = "";
          return line;
        }
        if (
          fence ||
          !/^\\?#chatgpt-mermaid-[^{}]{1,120}\{font-family:/.test(line) ||
          line.indexOf("#chatgpt-mermaid-", 3) < 0
        )
          return line;
        // Consume only the scoped style run. Braces inside the following prose are content.
        let last = -1,
          braces = 0;
        for (let i = 0; i < line.length; i++) {
          if (line[i] === "{") braces++;
          if (line[i] === "}" && --braces === 0) {
            last = i;
            if (
              !/^\s*(?:\\?#chatgpt-mermaid-|@(?:-webkit-)?keyframes|@media)/.test(
                line.slice(i + 1, i + 96),
              )
            )
              break;
          }
        }
        if (last < 0) return line;
        const key = prefix + index;
        if (collision) return line;
        const label = line.slice(last + 1);
        const missing = "图示只保留可用标签，缺少源码和连接关系。";
        context.diagnostics.warn("diagram-partial", missing);
        labels.set(
          key,
          group(
            "diagram",
            label ? [{ type: "paragraph", children: [{ type: "text", value: label }] }] : [],
            "mermaid-css",
            "line " + (index + 1),
            missing,
          ),
        );
        return "\n" + key + "\n";
      })
      .join("\n");
  }
  const tree = processor.parse(prepared) as unknown as MdNode;
  const nodes = tree.children ?? [];
  collectDefinitions(nodes, context.definitions);
  const blocks = convertBlocks(nodes, context, depth);
  if (!labels.size) return blocks;
  return blocks.map((b) =>
    b.type === "paragraph" && b.children.length === 1 && b.children[0].type === "text"
      ? (labels.get(b.children[0].value) ?? b)
      : b,
  );
}

export function markdownInlineToBlocks(source: string, context: MarkdownContext): Block[] {
  return markdownToBlocks(source, context, 0);
}

function convertBlocks(nodes: MdNode[], context: MarkdownContext, depth: number): Block[] {
  if (depth > LIMITS.maxNestingDepth) {
    const text = nodes
      .map((node) => node.value ?? collectText(node))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    context.diagnostics.warn("nesting-limit", "内容嵌套层级过深，超出部分已降级为纯文本。");
    return text ? [{ type: "paragraph", children: [{ type: "text", value: text }] }] : [];
  }
  const out: Block[] = [];
  for (const node of nodes) {
    out.push(...convertBlock(node, context, depth));
  }
  return out;
}

function collectText(node: MdNode): string {
  if (node.value) return node.value;
  return (node.children ?? []).map((child) => collectText(child)).join(" ");
}

function convertBlock(node: MdNode, context: MarkdownContext, depth: number): Block[] {
  switch (node.type) {
    case "paragraph": {
      const children = finalizeInlines(convertInlines(node.children ?? [], context, depth));
      return children.length ? [{ type: "paragraph", children }] : [];
    }
    case "heading": {
      const level = Math.min(6, Math.max(1, Math.round(node.depth ?? 1))) as 1 | 2 | 3 | 4 | 5 | 6;
      const children = finalizeInlines(convertInlines(node.children ?? [], context, depth));
      return children.length ? [{ type: "heading", level, children }] : [];
    }
    case "code": {
      let code = (node.value ?? "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
      if (!code.trim()) return [];
      if (code.startsWith("\uFEFF")) code = code.slice(1);
      const lang = normalizeLang(node.lang);
      const title = parseCodeTitle(node.meta);
      return [
        {
          type: "code",
          ...(lang ? { lang } : {}),
          ...(title ? { title } : {}),
          code,
        },
      ];
    }
    case "math": {
      const tex = (node.value ?? "").trim();
      return tex ? [{ type: "math", tex }] : [];
    }
    case "blockquote": {
      const blocks = convertBlocks(node.children ?? [], context, depth + 1);
      return blocks.length ? [{ type: "blockquote", blocks }] : [];
    }
    case "list": {
      const items: ListItem[] = [];
      for (const itemNode of node.children ?? []) {
        if (itemNode.type !== "listItem") continue;
        const checked =
          itemNode.checked === true ? true : itemNode.checked === false ? false : null;
        items.push({
          checked,
          blocks: convertBlocks(itemNode.children ?? [], context, depth + 1),
        });
      }
      if (!items.length) return [];
      return [
        {
          type: "list",
          ordered: node.ordered === true,
          start: typeof node.start === "number" && node.start > 0 ? node.start : 1,
          tight: node.spread !== true,
          items,
        },
      ];
    }
    case "table": {
      const table = convertTable(node, context, depth);
      return table ? [table] : [];
    }
    case "thematicBreak":
      return [{ type: "thematicBreak" }];
    case "html": {
      const raw = node.value ?? "";
      if (!raw.trim()) return [];
      return blocksFromHtmlFragment(raw, context.htmlState);
    }
    case "footnoteDefinition": {
      const label = node.label ?? node.identifier ?? "?";
      const prefix: Block = {
        type: "paragraph",
        children: [{ type: "strong", children: [{ type: "text", value: `[${label}]` }] }],
      };
      const body = convertBlocks(node.children ?? [], context, depth + 1);
      if(/^[\p{L}\p{N}_-]{1,80}$/u.test(label))return [{type:"blockquote",footnote:label,blocks:body}];
      return [prefix, ...body];
    }
    case "definition":
    case "yaml":
    case "toml":
      return [];
    default: {
      if (node.children?.length) return convertBlocks(node.children, context, depth);
      if (node.value?.trim()) {
        return [{ type: "paragraph", children: [{ type: "text", value: node.value.trim() }] }];
      }
      return [];
    }
  }
}

function parseCodeTitle(meta: string | null | undefined): string | undefined {
  if (!meta) return undefined;
  const match = /(?:title|filename)=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(meta);
  const title = match?.[1] ?? match?.[2] ?? match?.[3];
  return title?.trim() || undefined;
}

function convertTable(node: MdNode, context: MarkdownContext, depth: number): Block | null {
  const align = (node.align ?? []).map<Align>((value) =>
    value === "left" || value === "center" || value === "right" ? value : null,
  );
  const rows: TableRow[] = [];
  let cellCount = 0;
  const rowNodes = (node.children ?? []).filter((row) => row.type === "tableRow");
  for (const row of rowNodes) cellCount += (row.children ?? []).length;
  if (cellCount > LIMITS.maxTableCells) {
    context.diagnostics.warn("table-limit", "表格单元格总数超过处理上限，已按纯文本保留该表格。");
    const text = rowNodes
      .map((row) =>
        (row.children ?? [])
          .map((cell) => collectText(cell).replace(/\s+/g, " ").trim())
          .join(" | "),
      )
      .join("\n");
    return text ? { type: "paragraph", children: [{ type: "text", value: text }] } : null;
  }
  rowNodes.forEach((rowNode, rowIndex) => {
    const header = rowIndex === 0;
    const cells: TableCell[] = (rowNode.children ?? []).map((cellNode, colIndex) => {
      const inlines = finalizeInlines(convertInlines(cellNode.children ?? [], context, depth + 1));
      const blocks: Block[] = inlines.length ? [{ type: "paragraph", children: inlines }] : [];
      return {
        header,
        align: align[colIndex] ?? null,
        blocks,
      };
    });
    rows.push({ header, cells });
  });
  if (!rows.length) return null;
  return { type: "table", align, rows };
}

const INLINE_DANGEROUS_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "frame",
  "frameset",
  "template",
  "noscript",
  "svg",
  "math",
  "form",
  "textarea",
  "select",
  "button",
]);

const INLINE_HTML_WRAPPERS: Record<string, Inline["type"]> = {
  mark: "mark",
  kbd: "kbd",
  sub: "sub",
  sup: "sup",
};

function inlineHtmlTag(raw: string, closing: boolean): string | null {
  const pattern = closing
    ? /^<\/\s*([a-zA-Z][a-zA-Z0-9-]*)\s*>$/
    : /^<\s*([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>$/;
  const match = pattern.exec(raw.trim());
  if (!match) return null;
  if (!closing && raw.trim().endsWith("/>")) return null;
  return match[1].toLowerCase();
}

function convertInlines(nodes: MdNode[], context: MarkdownContext, depth: number): Inline[] {
  if (depth > LIMITS.maxNestingDepth) {
    const text = nodes
      .map((node) => collectText(node))
      .join(" ")
      .trim();
    return text ? [{ type: "text", value: text }] : [];
  }
  const out: Inline[] = [];
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node.type === "html") {
      const raw = node.value ?? "";
      const openTag = inlineHtmlTag(raw, false);
      if (openTag && INLINE_DANGEROUS_TAGS.has(openTag)) {
        let nesting = 1;
        let closeIndex = -1;
        for (let cursor = index + 1; cursor < nodes.length; cursor += 1) {
          const candidate = nodes[cursor];
          if (candidate.type !== "html") continue;
          const value = candidate.value ?? "";
          if (inlineHtmlTag(value, false) === openTag) nesting += 1;
          else if (inlineHtmlTag(value, true) === openTag) {
            nesting -= 1;
            if (nesting === 0) {
              closeIndex = cursor;
              break;
            }
          }
          if (openTag === "script" || openTag === "style") {
            // Raw text elements are not tokenized as nested HTML tags.
            if (inlineHtmlTag(value, true) === openTag) {
              closeIndex = cursor;
              break;
            }
          }
        }
        if (closeIndex > index) {
          context.htmlState.diagnostics.warn(
            "unsafe-html-removed",
            "已移除粘贴内容中的不安全或不可执行元素。",
            `<${openTag}>`,
          );
          index = closeIndex;
          continue;
        }
      }
      const wrapper = openTag ? INLINE_HTML_WRAPPERS[openTag] : undefined;
      if (openTag && wrapper) {
        let nesting = 1;
        let closeIndex = -1;
        for (let cursor = index + 1; cursor < nodes.length; cursor += 1) {
          const candidate = nodes[cursor];
          if (candidate.type !== "html") continue;
          const value = candidate.value ?? "";
          const opened = inlineHtmlTag(value, false);
          const closed = inlineHtmlTag(value, true);
          if (opened === openTag) nesting += 1;
          else if (closed === openTag) {
            nesting -= 1;
            if (nesting === 0) {
              closeIndex = cursor;
              break;
            }
          }
        }
        if (closeIndex > index) {
          const inner = convertInlines(nodes.slice(index + 1, closeIndex), context, depth + 1);
          if (inner.length) {
            if (wrapper === "mark") out.push({ type: "mark", children: inner });
            else if (wrapper === "kbd") out.push({ type: "kbd", children: inner });
            else if (wrapper === "sub") out.push({ type: "sub", children: inner });
            else out.push({ type: "sup", children: inner });
          }
          index = closeIndex;
          continue;
        }
      }
    }
    out.push(...convertInline(node, context, depth));
  }
  return out;
}

function convertInline(node: MdNode, context: MarkdownContext, depth: number): Inline[] {
  switch (node.type) {
    case "text": {
      const value = smartText(node.value ?? "");
      return value ? [{ type: "text", value }] : [];
    }
    case "emphasis":
    case "strong":
    case "delete": {
      const children = convertInlines(node.children ?? [], context, depth + 1);
      if (!children.length) return [];
      if (node.type === "emphasis") return [{ type: "emphasis", children }];
      if (node.type === "strong") return [{ type: "strong", children }];
      return [{ type: "delete", children }];
    }
    case "inlineCode": {
      const value = stripControlChars(stripZeroWidth(node.value ?? "")).replace(/\s+/g, " ");
      return value ? [{ type: "inlineCode", value }] : [];
    }
    case "break":
      return [{ type: "break" }];
    case "inlineMath": {
      const tex = (node.value ?? "").trim();
      return tex ? [{ type: "math", tex }] : [];
    }
    case "link": {
      const children = convertInlines(node.children ?? [], context, depth + 1);
      return linkFromParts(node.url ?? "", node.title ?? "", children, context.diagnostics);
    }
    case "linkReference": {
      const children = convertInlines(node.children ?? [], context, depth + 1);
      const definition = node.identifier ? context.definitions.get(node.identifier) : undefined;
      if (!definition) {
        context.diagnostics.warn(
          "link-reference-missing",
          "找不到引用式链接的定义，已保留链接文字。",
          node.identifier,
        );
        return children;
      }
      return linkFromParts(definition.url, definition.title ?? "", children, context.diagnostics);
    }
    case "image": {
      return imageFromParts(node.url ?? "", node.alt ?? "", node.title ?? "", context.diagnostics);
    }
    case "imageReference": {
      const definition = node.identifier ? context.definitions.get(node.identifier) : undefined;
      if (!definition) {
        const alt = (node.alt ?? node.label ?? "").trim();
        return alt ? [{ type: "text", value: alt }] : [];
      }
      return imageFromParts(
        definition.url,
        node.alt ?? node.label ?? "",
        definition.title ?? "",
        context.diagnostics,
      );
    }
    case "footnoteReference": {
      const label = node.label ?? node.identifier ?? "?";
      return [
        {
          type: "sup",
          ...(/^[\p{L}\p{N}_-]{1,80}$/u.test(label)?{footnote:label}:{}),
          children: [{ type: "text", value: `[${label}]` }],
        },
      ];
    }
    case "html": {
      const raw = node.value ?? "";
      if (!raw.trim()) return [];
      return inlineFromHtmlFragment(raw, context.htmlState);
    }
    default: {
      if (node.children?.length) return convertInlines(node.children, context, depth + 1);
      if (node.value) {
        const value = smartText(node.value);
        return value ? [{ type: "text", value }] : [];
      }
      return [];
    }
  }
}

function smartText(raw: string): string {
  if(raw.length<=4096 && raw.includes("\n") && /[：:]\s*[≈约−+\d-]/.test(raw))
    return stripControlChars(stripZeroWidth(raw)).replace(/\r\n?/g,"\n");
  const cleaned = stripControlChars(stripZeroWidth(raw)).replace(/\r\n?/g, "\n");
  return cleaned.replace(/[ \t]*\n[ \t]*/g, (_match, offset: number, whole: string) => {
    const before = whole[offset - 1];
    const after = whole[offset + _match.length];
    if (!before || !after) return "";
    return isCjk(before) || isCjk(after) ? "" : " ";
  });
}

function finalizeInlines(inlines: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const node of inlines) {
    if (node.type === "text") {
      if (!node.value) continue;
      const prev = merged[merged.length - 1];
      if (prev?.type === "text") prev.value += node.value;
      else merged.push({ type: "text", value: node.value });
    } else {
      merged.push(node);
    }
  }
  while (merged.length && merged[0].type === "break") merged.shift();
  while (merged.length && merged[merged.length - 1].type === "break") merged.pop();
  const first = merged[0];
  if (first?.type === "text") {
    first.value = first.value.replace(/^\s+/, "");
    if (!first.value) merged.shift();
  }
  const last = merged[merged.length - 1];
  if (last?.type === "text") {
    last.value = last.value.replace(/\s+$/, "");
    if (!last.value) merged.pop();
  }
  return merged;
}
