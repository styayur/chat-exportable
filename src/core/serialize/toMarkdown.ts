import {tableGrid} from "../tableGrid";
import { readingSnapshot } from "../interaction/runtime";
import { roleLabel } from "../ir";
import type { Block, Conversation, Inline, Message } from "../types";

interface InlineContext {
  inTable?: boolean;
}

export interface MarkdownExportOptions {
  locale?: "zh" | "en";
}

function escapeText(text: string, inTable: boolean): string {
  let out = text.replace(/\n/g, " ");
  out = out.replace(inTable ? /[\\|`*_[\]<>~]/g : /[\\`*_[\]<>~]/g, (char) => "\\" + char);

  out = out.replace(/^([ \t]*)([#>+-])(?=\s|$)/gm, "$1\\$2");
  out = out.replace(/^([ \t]*)(\d+)([.)])(?=\s|$)/gm, "$1$2\\$3");
  return out;
}

function inlineCodeToMarkdown(value: string): string {
  const runs = value.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(longest + 1);
  const needsPadding =
    value.startsWith("`") || value.endsWith("`") || (value.startsWith(" ") && value.endsWith(" "));
  const pad = needsPadding ? " " : "";
  return `${fence}${pad}${value}${pad}${fence}`;
}

function linkDestination(href: string): string {
  if (/[\s()<>]/.test(href)) return `<${href.replace(/>/g, "%3E")}>`;
  return href;
}

function linkTitle(title: string | undefined): string {
  if (!title) return "";
  return ` "${title.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function inlineToMarkdown(inlines: readonly Inline[], ctx: InlineContext = {}): string {
  const inTable = ctx.inTable === true;
  let out = "";
  for (const node of inlines) {
    switch (node.type) {
      case "text":
        out += inTable
          ? escapeText(node.value, true)
          : node.value
              .split("\n")
              .map((s) => escapeText(s, false))
              .join("  \n");
        break;
      case "strong":
        out += `**${inlineToMarkdown(node.children, ctx)}**`;
        break;
      case "emphasis":
        out += `*${inlineToMarkdown(node.children, ctx)}*`;
        break;
      case "delete":
        out += `~~${inlineToMarkdown(node.children, ctx)}~~`;
        break;
      case "inlineCode":
        out += inlineCodeToMarkdown(node.value);
        break;
      case "math": {
        const tex = node.tex.replace(/\n+/g, " ").trim();
        out += `$${tex}$`;
        break;
      }
      case "break":
        out += inTable ? "<br>" : "  \n";
        break;
      case "link": {
        const label = inlineToMarkdown(node.children, ctx);
        out += `[${label}](${linkDestination(node.href)}${linkTitle(node.title)})`;
        break;
      }
      case "image": {
        if (node.kind === "blocked" || !node.src) {
          out += escapeText(node.alt, inTable);
        } else {
          const alt = node.alt.replace(/[[\]]/g, (char) => `\\${char}`);
          out += `![${alt}](${linkDestination(node.src)}${linkTitle(node.title)})`;
        }
        break;
      }
      case "sub":
        out += `<sub>${inlineToMarkdown(node.children, ctx)}</sub>`;
        break;
      case "sup":
        if(node.footnote){out+="[^"+node.footnote+"]";break}
        out += `<sup>${inlineToMarkdown(node.children, ctx)}</sup>`;
        break;
      case "mark":
        out += `<mark>${inlineToMarkdown(node.children, ctx)}</mark>`;
        break;
      case "kbd":
        out += `<kbd>${inlineToMarkdown(node.children, ctx)}</kbd>`;
        break;
      case "attachment": {
        const name = inlineCodeToMarkdown(node.name);
        if (node.available && node.href) {
          out += `[${name}](${linkDestination(node.href)})`;
        } else {
          out += name;
        }
        break;
      }
    }
  }
  return out;
}

function cellBlocksToMarkdown(blocks: readonly Block[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === "paragraph" || block.type === "heading") {
      parts.push(inlineToMarkdown(block.children, { inTable: true }));
    } else {
      const text = blockPlainForCell(block);
      if (text) parts.push(escapeText(text, true).replace(/\n/g, "<br>"));
    }
  }
  return parts.join("<br>").replace(/\r?\n/g, " ").trim();
}

function blockPlainForCell(block: Block): string {
  const lines: string[] = [];
  const visit = (item: Block): void => {
    if (item.type === "paragraph" || item.type === "heading") {
      lines.push(inlineToMarkdown(item.children, { inTable: true }));
    } else if (item.type === "list") {
      for (const li of item.items) {
        lines.push(li.blocks.map(blockPlainForCell).join(" "));
      }
    } else if (item.type === "blockquote" || item.type === "semantic") {
      lines.push(item.blocks.map(blockPlainForCell).join(" "));
    } else if (item.type === "code" || item.type === "mermaid") {
      lines.push(item.code.replace(/\n/g, " "));
    } else if (item.type === "math") {
      lines.push(item.tex.replace(/\n/g, " "));
    } else if (item.type === "table") {
      for (const row of item.rows) {
        lines.push(
          row.cells.map((cell) => cell.blocks.map(blockPlainForCell).join(" ")).join(" | "),
        );
      }
    }
  };
  visit(block);
  return lines.join(" ").trim();
}

function tableToMarkdown(block: Extract<Block, { type: "table" }>): string {
  if (!block.rows.length) return "";
  block={...block,rows:tableGrid(block).rows};
  const columnCount = block.rows.reduce(
    (max, row) =>
      Math.max(
        max,
        row.cells.reduce((sum, cell) => sum + (cell.colspan ?? 1), 0),
      ),
    0,
  );
  const cols = Math.max(1, columnCount, block.align.length);
  const align = Array.from({ length: cols }, (_, index) => block.align[index] ?? null);
  const separator = align
    .map((value) =>
      value === "left" ? ":---" : value === "center" ? ":---:" : value === "right" ? "---:" : "---",
    )
    .join(" | ");

  const formatRow = (row: Extract<Block, { type: "table" }>["rows"][number]): string => {
    const cells: string[] = [];
    for (const cell of row.cells) {
      const text = cellBlocksToMarkdown(cell.blocks);
      cells.push(text);
      const span = Math.max(1, cell.colspan ?? 1);
      for (let extra = 1; extra < span; extra += 1) cells.push("");
    }
    while (cells.length < cols) cells.push("");
    return `| ${cells.slice(0, cols).join(" | ")} |`;
  };

  const firstRow = block.rows[0];
  const firstIsHeader = firstRow.header;
  const lines: string[] = [];
  if (firstIsHeader) {
    lines.push(formatRow(firstRow));
    lines.push(`| ${separator} |`);
    for (const row of block.rows.slice(1)) lines.push(formatRow(row));
  } else {
    lines.push(`| ${Array.from({ length: cols }, () => "").join(" | ")} |`);
    lines.push(`| ${separator} |`);
    for (const row of block.rows) lines.push(formatRow(row));
  }
  return lines.join("\n");
}

function listToMarkdown(block: Extract<Block, { type: "list" }>): string {
  const rows: string[] = [];
  block.items.forEach((item, index) => {
    const marker = block.ordered ? `${(block.start || 1) + index}. ` : "- ";
    const indent = " ".repeat(marker.length);
    const checkbox = item.checked === true ? "[x] " : item.checked === false ? "[ ] " : "";
    const blocks = item.blocks;
    let body = "";
    blocks.forEach((child, childIndex) => {
      const rendered = blockToMarkdown(child);
      if (childIndex === 0) {
        body += rendered;
      } else {
        const previous = blocks[childIndex - 1];
        const tightNested = child.type === "list" && previous.type !== "code";
        body += (tightNested ? "\n" : "\n\n") + rendered;
      }
    });
    const lines = body.split("\n");
    const first = lines.shift() ?? "";
    const head = `${marker}${checkbox}${first}`;
    const rest = lines.map((line) => (line ? indent + line : ""));
    rows.push([head, ...rest].join("\n"));
  });
  return rows.join("\n");
}

function blockToMarkdown(block: Block): string {
  switch (block.type) {
    case "paragraph":
      return inlineToMarkdown(block.children);
    case "heading":
      return `${"#".repeat(block.level)} ${inlineToMarkdown(block.children)}`;
    case "list":
      return listToMarkdown(block);
    case "semantic": {
      const l = block.layout;
      if (l?.arrow) return l.arrow;
      if (l?.kind === "divider") return "---";
      if (block.interaction) {
        const reading = readingSnapshot(block.interaction)
          .split("\n")
          .map((s) => "> " + escapeText(s, false))
          .join("\n");
        return block.interaction.version === 2
          ? reading
          : [blocksToMarkdown(block.blocks), reading].filter(Boolean).join("\n\n");
      }
      const items = block.blocks.map(blockToMarkdown).filter(Boolean);
      const label = l?.label ? "**" + escapeText(l.label, false) + "**" : "";
      const segments = l?.segments?.map((s) => s.tone + " " + s.percent + "%").join(" / ");
      const list = (rows: string[]) =>
        rows.map((s) => "- " + s.replace(/\n(?!\n|$)/g, "\n  ")).join("\n");
      let body = items.join("\n\n");
      if (
        l?.kind === "flow" &&
        block.blocks.every(
          (b) =>
            b.type === "paragraph" || (b.type === "semantic" && b.layout?.kind === "connector"),
        )
      )
        body = items.join(" ");
      else if (
        l &&
        ["grid", "row", "branch", "metricGroup", "flow"].includes(l.kind) &&
        items.length > 1
      )
        body = list(items);
      else if (l?.kind === "card" || block.rule === "repeated-figure@1")
        body = body
          .split("\n")
          .map((s) => (s ? "> " + s : ">"))
          .join("\n");
      else if (block.kind === "reference" && items.length > 1) body = list(items);
      else if (block.kind === "grid" && block.rule === "label-score@1" && items.length % 2 === 0)
        body = list(items.flatMap((s, i) => (i % 2 ? [] : [s + " · " + items[i + 1]])));
      else if (
        l &&
        ["column", "container", "group"].includes(l.kind) &&
        items.length > 1 &&
        block.blocks.every(
          (b) =>
            b.type === "paragraph" ||
            b.type === "heading" ||
            (b.type === "semantic" && b.rule === "component-field@1"),
        )
      )
        body = items.join("  \n");
      return [label, segments, body].filter(Boolean).join("\n\n");
    }
    case "blockquote": {
      if(block.footnote)return "[^"+block.footnote+"]: "+blocksToMarkdown(block.blocks).replace(/\n/g,"\n    ");
      const inner = blocksToMarkdown(block.blocks);
      return inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
    }
    case "code": {
      const runs = block.code.match(/`+/g) ?? [];
      const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
      const fence = "`".repeat(Math.max(3, longest + 1));
      const title = block.title
        ? ' title="' + block.title.replace(/[\r\n]/g, " ").replace(/[\\"]/g, "\\$&") + '"'
        : "";
      return `${fence}${block.lang ?? ""}${title}\n${block.code}\n${fence}`;
    }
    case "math":
      return `$$\n${block.tex}\n$$`;
    case "mermaid":
      return `\`\`\`mermaid\n${block.code}\n\`\`\``;
    case "table":
      return tableToMarkdown(block);
    case "thematicBreak":
      return "---";
  }
}

export function blocksToMarkdown(blocks: readonly Block[]): string {
  return blocks
    .map((block) => blockToMarkdown(block))
    .filter((part) => part.trim().length > 0)
    .join("\n\n");
}

export function messageToMarkdown(message: Message): string {
  const body = blocksToMarkdown(message.blocks);
  const label = message.roleLabel?.trim() || roleLabel(message.role, "en");
  return `**${label}**\n\n${body}\n`;
}

export function conversationToMarkdown(
  conversation: Conversation,
  options: MarkdownExportOptions = {},
): string {
  const locale = options.locale ?? "en";
  if (conversation.messages.length === 1) {
    return `${blocksToMarkdown(conversation.messages[0].blocks)}\n`;
  }
  const parts = conversation.messages.map((message) => {
    const label = message.roleLabel?.trim() || roleLabel(message.role, locale);
    return `**${label}**\n\n${blocksToMarkdown(message.blocks)}`;
  });
  return `${parts.join("\n\n---\n\n")}\n`;
}
