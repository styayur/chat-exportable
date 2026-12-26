import {componentText} from "./interaction/runtime";
import type {
  Block,
  Conversation,
  ConversationStats,
  Inline,
  Message,
  Role,
} from "./types";

const CJK_RE = /[\u2E80-\u2FFF\u3000-\u303F\u3040-\u30FF\u3100-\u312F\u3200-\u32FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

export function isCjk(char: string | undefined): boolean {
  return !!char && CJK_RE.test(char);
}

export function cjkFriendlyJoin(left: string, right: string): string {
  if (!left || !right) return left + right;
  const a = left[left.length - 1];
  const b = right[0];
  const noSpace =
    isCjk(a) || isCjk(b) || /[，。！？；：、）》」』】]/.test(a) || /[（《「『【]/.test(b);
  return noSpace ? left + right : `${left} ${right}`;
}

export function walkBlocks(blocks: readonly Block[], visit: (block: Block) => void): void {
  for (const block of blocks) {
    visit(block);
    if (block.type === "list") {
      for (const item of block.items) walkBlocks(item.blocks, visit);
    } else if (block.type === "blockquote" || block.type === "semantic") {
      walkBlocks(block.blocks, visit);
    } else if (block.type === "table") {
      for (const row of block.rows) {
        for (const cell of row.cells) walkBlocks(cell.blocks, visit);
      }
    }
  }
}

export function mapBlocks(blocks: Block[], fn: (block: Block) => Block | null): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    if (block.type === "list") {
      const next: Block = {
        ...block,
        items: block.items.map((item) => ({ ...item, blocks: mapBlocks(item.blocks, fn) })),
      };
      const mapped = fn(next);
      if (mapped) out.push(mapped);
    } else if (block.type === "blockquote" || block.type === "semantic") {
      const next: Block = { ...block, blocks: mapBlocks(block.blocks, fn) };
      const mapped = fn(next);
      if (mapped) out.push(mapped);
    } else if (block.type === "table") {
      const next: Block = {
        ...block,
        rows: block.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) => ({ ...cell, blocks: mapBlocks(cell.blocks, fn) })),
        })),
      };
      const mapped = fn(next);
      if (mapped) out.push(mapped);
    } else {
      const mapped = fn(block);
      if (mapped) out.push(mapped);
    }
  }
  return out;
}

export function inlineToPlainText(inlines: readonly Inline[]): string {
  let out = "";
  for (const node of inlines) {
    switch (node.type) {
      case "text":
        out += node.value;
        break;
      case "inlineCode":
        out += node.value;
        break;
      case "math":
        out += node.tex;
        break;
      case "break":
        out += "\n";
        break;
      case "image":
        out += node.alt;
        break;
      case "attachment":
        out += node.name;
        break;
      default:
        out += inlineToPlainText(node.children);
    }
  }
  return out;
}

export function blocksToPlainText(blocks: readonly Block[]): string {
  return blocks.map((block) => blockToPlainText(block)).filter((part) => part.length > 0).join("\n\n");
}

function blockToPlainText(block: Block): string {
  switch (block.type) {
    case "paragraph":
    case "heading":
      return inlineToPlainText(block.children);
    case "list":
      return block.items
        .map((item, index) => {
          const marker = block.ordered ? `${(block.start || 1) + index}. ` : "- ";
          const checkbox = item.checked === true ? "[x] " : item.checked === false ? "[ ] " : "";
          const body = blocksToPlainText(item.blocks);
          return marker + checkbox + body.replace(/\n/g, "\n  ");
        })
        .join("\n");
    case "semantic":
      return [block.layout?.label,block.layout?.segments?.map(s=>s.percent+"%").join(" / "),block.layout?.arrow,block.interaction?.version===2?componentText(block.interaction):"",blocksToPlainText(block.blocks),block.layout?.note].filter(Boolean).join("\n");
    case "blockquote":
      return blocksToPlainText(block.blocks)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "code":
      return block.code;
    case "math":
      return block.tex;
    case "mermaid":
      return block.code;
    case "table":
      return block.rows
        .map((row) =>
          row.cells
            .map((cell) => blocksToPlainText(cell.blocks).replace(/\s*\n\s*/g, " ").trim())
            .join(" | "),
        )
        .join("\n");
    case "thematicBreak":
      return "---";
  }
}

export function messagesToPlainText(messages: readonly Message[]): string {
  return messages.map((message) => blocksToPlainText(message.blocks)).join("\n\n");
}

export function conversationToPlainText(conversation: Conversation): string {
  return messagesToPlainText(conversation.messages);
}

export function deriveTitle(messages: readonly Message[]): string {
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block.type === "heading") {
        const text = collapseTitle(inlineToPlainText(block.children));
        if (text) return truncateText(text, 72);
      }
    }
  }
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block.type === "paragraph") {
        const text = collapseTitle(inlineToPlainText(block.children));
        if (text) return truncateText(text, 60);
      }
      if (block.type === "list" || block.type === "blockquote" || block.type === "semantic") {
        const text = collapseTitle(blocksToPlainText([block]));
        if (text) return truncateText(text, 60);
      }
    }
  }
  return "";
}

function collapseTitle(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function truncateText(value: string, max: number): string {
  const chars = [...value];
  if (chars.length <= max) return value;
  return `${chars.slice(0, Math.max(1, max - 1)).join("").trimEnd()}…`;
}

export function countWords(text: string): number {
  const cjkChars = text.match(new RegExp(CJK_RE.source, "g"))?.length ?? 0;
  const latinText = text.replace(new RegExp(CJK_RE.source, "g"), " ");
  const words = latinText.match(/[A-Za-z0-9_]+(?:['’][A-Za-z]+)?/g)?.length ?? 0;
  return cjkChars + words;
}

function walkInlines(inlines: readonly Inline[], visit: (node: Inline) => void): void {
  for (const node of inlines) {
    visit(node);
    if ("children" in node) walkInlines(node.children, visit);
  }
}

export function computeStats(messages: readonly Message[]): ConversationStats {
  let blockCount = 0;
  let headingCount = 0;
  let codeBlockCount = 0;
  let mathCount = 0;
  let tableCount = 0;
  let mermaidCount = 0;
  let imageCount = 0;

  for (const message of messages) {
    walkBlocks(message.blocks, (block) => {
      blockCount += 1;
      if (block.type === "paragraph" || block.type === "heading") {
        if (block.type === "heading") headingCount += 1;
        walkInlines(block.children, (node) => {
          if (node.type === "math") mathCount += 1;
          if (node.type === "image") imageCount += 1;
        });
      } else if (block.type === "code") {
        codeBlockCount += 1;
      } else if (block.type === "math") {
        mathCount += 1;
      } else if (block.type === "table") {
        tableCount += 1;
      } else if (block.type === "mermaid") {
        mermaidCount += 1;
      }
    });
  }

  const plain = messagesToPlainText(messages);
  return {
    messageCount: messages.length,
    blockCount,
    charCount: plain.length,
    wordCount: countWords(plain),
    headingCount,
    codeBlockCount,
    mathCount,
    tableCount,
    mermaidCount,
    imageCount,
  };
}

export function roleLabel(role: Role, locale: "zh" | "en"): string {
  if (locale === "zh") {
    switch (role) {
      case "user":
        return "用户";
      case "assistant":
        return "助手";
      case "system":
        return "系统";
      case "tool":
        return "工具";
      default:
        return "未标注角色";
    }
  }
  switch (role) {
    case "user":
      return "User";
    case "assistant":
      return "Assistant";
    case "system":
      return "System";
    case "tool":
      return "Tool";
    default:
      return "Unlabeled";
  }
}

export function safeFileStem(title: string, fallback: string): string {
  const cleaned = title
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64)
    .replace(/[. ]+$/g, "");
  return cleaned || fallback;
}
