import { validateLayout } from "../layout";
import { identity, validateIdentity, type Identity } from "../identity";
import { validateModel } from "../interaction/runtime";
import { analyze } from "../evidence";
import { walkBlocks } from "../ir";
import { createDiagram } from "../geometry";
import { semanticKinds, type SemanticBlock } from "../types";
import { LIMITS, InputLimitError } from "../limits";
import type {
  Align,
  Block,
  Conversation,
  ConversationStats,
  Diagnostic,
  Inline,
  Message,
  Role,
  SourceInfo,
  TableCell,
  TableRow,
} from "../types";

export interface ExportedSource {
  format: SourceInfo["format"];
  adapter: string;
  hasHtml: boolean;
  hasText: boolean;
  htmlChars: number;
  textChars: number;
  extractedAt: string;
}

export interface ExportedConversation {
  identity?: Identity;
  lineage?: Conversation["lineage"];
  analysis?: ReturnType<typeof analyze>;
  irVersion: 1;
  title: string;
  source: ExportedSource;
  messages: Message[];
  stats: ConversationStats;
  diagnostics: Diagnostic[];
  createdAt: string;
}

export interface ConversationExport {
  format: "chat-exportable/conversation";
  schemaVersion: 1 | 2 | 3 | 4;
  exportedAt: string;
  conversation: ExportedConversation;
}

export function buildConversationExport(
  conversation: Conversation,
  exportedAt: string = new Date().toISOString(),
): ConversationExport {
  let structured = false,
    rich = false,
    interactive = false;
  for (const message of conversation.messages)
    walkBlocks(message.blocks, (b) => {
      if (b.type === "semantic") {
        rich = true;
        if (
          b.layout ||
          b.interaction?.version === 2 ||
          b.interaction?.hypothesis ||
          b.interaction?.controls.some(
            (c) => c.label || c.min === null || c.max === null || typeof c.step !== "number",
          ) ||
          b.interaction?.outputs.some((o) => o.label || o.unit || o.decimals !== undefined)
        )
          structured = true;
      }
      if (b.type === "semantic" && b.interaction) interactive = true;
    });
  return {
    format: "chat-exportable/conversation",
    schemaVersion: structured ? 4 : interactive ? 3 : rich ? 2 : 1,
    exportedAt,
    conversation: {
      irVersion: 1,
      title: conversation.title,
      analysis: analyze(conversation),
      ...(conversation.lineage?{lineage:conversation.lineage}:{}),
      identity: identity(conversation),
      source: {
        format: conversation.source.format,
        adapter: conversation.source.adapter,
        hasHtml: conversation.source.hasHtml,
        hasText: conversation.source.hasText,
        htmlChars: conversation.source.htmlChars,
        textChars: conversation.source.textChars,
        extractedAt: conversation.source.extractedAt,
      },
      messages: conversation.messages,
      stats: conversation.stats,
      diagnostics: conversation.diagnostics,
      createdAt: conversation.createdAt,
    },
  };
}

export function conversationToJson(conversation: Conversation, pretty = true, exportedAt?:string): string {
  const payload = buildConversationExport(conversation,exportedAt);
  let json = JSON.stringify(payload, null, pretty ? 2 : 0).replace(/</g, "\\u003c");
  if (pretty && json.length >= LIMITS.maxTextChars)
    json = JSON.stringify(payload).replace(/</g, "\\u003c");
  if (json.length + 1 > LIMITS.maxJsonChars)
    throw new InputLimitError("input-too-large", "JSON export exceeds the import budget");
  // Apply the same structural limits before offering the download.
  parseConversationJson(json);
  return json + "\n";
}

function fail(path: string, expected: string): never {
  throw new Error(`Invalid conversation JSON at ${path}: expected ${expected}.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "string");
  return value;
}

function expectOptionalString(value: unknown, path: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  return expectString(value, path);
}

function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "boolean");
  return value;
}

function expectNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "number");
  return value;
}

function expectArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, "array");
  return value;
}

function validateAlign(value: unknown, path: string): Align {
  if (value === null || value === undefined) return null;
  if (value === "left" || value === "center" || value === "right") return value;
  fail(path, '"left" | "center" | "right" | null');
}

function note(v:unknown){
  if(v===undefined)return {};
  if(typeof v!=="string"||!/^[\p{L}\p{N}_-]{1,80}$/u.test(v))fail("footnote","identifier");
  return {footnote:v};
}

function validateInlines(value: unknown, path: string): Inline[] {
  const nodes = expectArray(value, path);
  return nodes.map((node, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(node)) fail(at, "inline object");
    const type = expectString(node.type, `${at}.type`);
    switch (type) {
      case "text":
        return { type: "text", value: expectString(node.value, `${at}.value`) };
      case "inlineCode":
        return { type: "inlineCode", value: expectString(node.value, `${at}.value`) };
      case "break":
        return { type: "break" };
      case "math": {
        const fallback = node.fallback === true;
        return {
          type: "math",
          tex: expectString(node.tex, `${at}.tex`),
          ...(fallback ? { fallback: true } : {}),
        };
      }
      case "image": {
        const kind = node.kind;
        if (kind !== "remote" && kind !== "data" && kind !== "blocked")
          fail(`${at}.kind`, "image kind");
        const title = expectOptionalString(node.title, `${at}.title`);
        return {
          type: "image",
          src: expectString(node.src, `${at}.src`),
          alt: expectString(node.alt, `${at}.alt`),
          ...(title !== undefined ? { title } : {}),
          kind,
        };
      }
      case "attachment": {
        const available = expectBoolean(node.available, `${at}.available`);
        const href = expectOptionalString(node.href, `${at}.href`);
        return {
          type: "attachment",
          name: expectString(node.name, `${at}.name`),
          ...(available && href ? { href } : {}),
          available: available && Boolean(href),
        };
      }
      case "link": {
        const title = expectOptionalString(node.title, `${at}.title`);
        return {
          type: "link",
          href: expectString(node.href, `${at}.href`),
          ...(title !== undefined ? { title } : {}),
          children: validateInlines(node.children, `${at}.children`),
        };
      }
      case "strong":
      case "emphasis":
      case "delete":
      case "sub":
      case "sup":
      case "mark":
      case "kbd":
        return {
          type,
          ...(type==="sup"?note(node.footnote):{}),
          ...(type==="emphasis" && node.citation===true ? {citation:true as const}:{}),
          children: validateInlines(node.children, `${at}.children`),
        };
      default:
        return fail(`${at}.type`, "known inline type");
    }
  });
}

function validateBlocks(value: unknown, path: string): Block[] {
  const blocks = expectArray(value, path);
  return blocks.map((block, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(block)) fail(at, "block object");
    const type = expectString(block.type, `${at}.type`);
    switch (type) {
      case "paragraph":
        return { type: "paragraph", children: validateInlines(block.children, `${at}.children`) };
      case "heading": {
        const level = expectNumber(block.level, `${at}.level`);
        if (!Number.isInteger(level) || level < 1 || level > 6) fail(`${at}.level`, "1..6");
        return {
          type: "heading",
          level: level as 1 | 2 | 3 | 4 | 5 | 6,
          children: validateInlines(block.children, `${at}.children`),
        };
      }
      case "list": {
        const items = expectArray(block.items, `${at}.items`).map((item, itemIndex) => {
          const itemAt = `${at}.items[${itemIndex}]`;
          if (!isRecord(item)) fail(itemAt, "list item object");
          const checked = item.checked;
          if (checked !== null && checked !== true && checked !== false) {
            fail(`${itemAt}.checked`, "boolean | null");
          }
          return {
            checked,
            blocks: validateBlocks(item.blocks, `${itemAt}.blocks`),
          };
        });
        return {
          type: "list",
          ordered: expectBoolean(block.ordered, `${at}.ordered`),
          start: expectNumber(block.start, `${at}.start`),
          tight: expectBoolean(block.tight, `${at}.tight`),
          items,
        };
      }
      case "semantic": {
        const kind = expectString(block.kind, at) as SemanticBlock["kind"];
        const level = block.level;
        if ((kind === "layout") !== (block.layout !== undefined)) fail(at, "matching layout kind");
        if (!semanticKinds.includes(kind)) fail(at, "semantic kind");
        if (level !== "exact" && level !== "reconstructed" && level !== "partial")
          fail(at, "recovery level");
        const missing = expectOptionalString(block.missing, at);
        const geometry = expectOptionalString(block.geometry, at);
        if (geometry && !createDiagram(document, geometry)) fail(at, "safe diagram");
        return {
          type,
          kind,
          level,
          rule: expectString(block.rule, at),
          source: expectString(block.source, at),
          ...(missing ? { missing } : {}),
          ...(geometry ? { geometry } : {}),
          ...(block.layout !== undefined ? { layout: validateLayout(block.layout) } : {}),
          ...(block.interaction !== undefined
            ? { interaction: validateModel(block.interaction) }
            : {}),
          blocks: validateBlocks(block.blocks, at),
        };
      }
      case "blockquote":
        return { type: "blockquote", ...note(block.footnote), blocks: validateBlocks(block.blocks, `${at}.blocks`) };
      case "code": {
        const lang = expectOptionalString(block.lang, `${at}.lang`);
        const title = expectOptionalString(block.title, `${at}.title`);
        const highlight = expectBoolean(block.highlight, `${at}.highlight`);
        return {
          type: "code",
          ...(lang ? { lang } : {}),
          ...(title ? { title } : {}),
          code: expectString(block.code, `${at}.code`),
          highlight,
        };
      }
      case "math": {
        const fallback = block.fallback === true;
        return {
          type: "math",
          tex: expectString(block.tex, `${at}.tex`),
          ...(fallback ? { fallback: true } : {}),
        };
      }
      case "mermaid":
        return { type: "mermaid", code: expectString(block.code, `${at}.code`) };
      case "thematicBreak":
        return { type: "thematicBreak" };
      case "table": {
        const align = expectArray(block.align, `${at}.align`).map((value, alignIndex) =>
          validateAlign(value, `${at}.align[${alignIndex}]`),
        );
        const rows: TableRow[] = expectArray(block.rows, `${at}.rows`).map((row, rowIndex) => {
          const rowAt = `${at}.rows[${rowIndex}]`;
          if (!isRecord(row)) fail(rowAt, "table row object");
          const cells: TableCell[] = expectArray(row.cells, `${rowAt}.cells`).map(
            (cell, cellIndex) => {
              const cellAt = `${rowAt}.cells[${cellIndex}]`;
              if (!isRecord(cell)) fail(cellAt, "table cell object");
              const colspan =
                cell.colspan === undefined
                  ? undefined
                  : expectNumber(cell.colspan, `${cellAt}.colspan`);
              const rowspan =
                cell.rowspan === undefined
                  ? undefined
                  : expectNumber(cell.rowspan, `${cellAt}.rowspan`);
              return {
                header: expectBoolean(cell.header, `${cellAt}.header`),
                align: validateAlign(cell.align, `${cellAt}.align`),
                ...(colspan !== undefined ? { colspan } : {}),
                ...(rowspan !== undefined ? { rowspan } : {}),
                blocks: validateBlocks(cell.blocks, `${cellAt}.blocks`),
              };
            },
          );
          return { header: expectBoolean(row.header, `${rowAt}.header`), cells };
        });
        return { type: "table", align, rows };
      }
      default:
        return fail(`${at}.type`, "known block type");
    }
  });
}

const ROLES: ReadonlySet<string> = new Set(["user", "assistant", "system", "tool", "unknown"]);
const SOURCE_FORMATS: ReadonlySet<string> = new Set([
  "html-chatgpt",
  "html-generic",
  "markdown",
  "plain",
  "conversation-json",
]);

function validateMessage(value: unknown, path: string): Message {
  if (!isRecord(value)) fail(path, "message object");
  const role = expectString(value.role, `${path}.role`);
  if (!ROLES.has(role)) fail(`${path}.role`, "known role");
  const roleLabel = expectOptionalString(value.roleLabel, `${path}.roleLabel`);
  const collapsed = value.collapsed === true ? true : undefined;
  return {
    id: expectString(value.id, `${path}.id`),
    role: role as Role,
    ...(roleLabel ? { roleLabel } : {}),
    blocks: validateBlocks(value.blocks, `${path}.blocks`),
    ...(collapsed ? { collapsed: true } : {}),
  };
}

function validateStats(value: unknown, path: string): ConversationStats {
  if (!isRecord(value)) fail(path, "stats object");
  return {
    messageCount: expectNumber(value.messageCount, `${path}.messageCount`),
    blockCount: expectNumber(value.blockCount, `${path}.blockCount`),
    charCount: expectNumber(value.charCount, `${path}.charCount`),
    wordCount: expectNumber(value.wordCount, `${path}.wordCount`),
    headingCount: expectNumber(value.headingCount, `${path}.headingCount`),
    codeBlockCount: expectNumber(value.codeBlockCount, `${path}.codeBlockCount`),
    mathCount: expectNumber(value.mathCount, `${path}.mathCount`),
    tableCount: expectNumber(value.tableCount, `${path}.tableCount`),
    mermaidCount: expectNumber(value.mermaidCount, `${path}.mermaidCount`),
    imageCount: expectNumber(value.imageCount, `${path}.imageCount`),
  };
}

function validateDiagnostics(value: unknown, path: string): Diagnostic[] {
  return expectArray(value, path).map((item, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) fail(at, "diagnostic object");
    const severity = item.severity;
    if (severity !== "info" && severity !== "warning" && severity !== "error") {
      fail(`${at}.severity`, "info | warning | error");
    }
    const detail = expectOptionalString(item.detail, `${at}.detail`);
    return {
      code: expectString(item.code, `${at}.code`),
      severity,
      message: expectString(item.message, `${at}.message`),
      ...(detail ? { detail } : {}),
      count: expectNumber(item.count, `${at}.count`),
    };
  });
}

export function parseConversationJson(text: string): ConversationExport {
  if (text.length > LIMITS.maxJsonChars)
    throw new InputLimitError("input-too-large", "JSON character limit");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid conversation JSON: ${(error as Error).message}`);
  }
  if (!isRecord(raw)) fail("$", "object");
  if (raw.format !== "chat-exportable/conversation")
    fail("$.format", '"chat-exportable/conversation"');
  if (
    raw.schemaVersion !== 1 &&
    raw.schemaVersion !== 2 &&
    raw.schemaVersion !== 3 &&
    raw.schemaVersion !== 4
  )
    fail("$.schemaVersion", "1, 2, 3 or 4");
  // Bound recursive validation before descending into untrusted objects.
  const pending: [unknown, number][] = [[raw, 0]];
  let count = 0;
  while (pending.length) {
    const pair = pending.pop();
    if (!pair) break;
    const [item, depth] = pair;
    if (depth > LIMITS.maxDomDepth)
      throw new InputLimitError("nesting-limit", "JSON nesting limit");
    if (item && typeof item === "object") {
      for (const key in item) {
        if (!Object.hasOwn(item, key)) continue;
        if (++count > LIMITS.maxJsonNodes) throw new InputLimitError("input-too-large","JSON node limit");
        pending.push([(item as Record<string,unknown>)[key], depth + 1]);
      }
    }
  }
  const exportedAt = expectString(raw.exportedAt, "$.exportedAt");
  if (!isRecord(raw.conversation)) fail("$.conversation", "object");
  const conv = raw.conversation;
  if (conv.irVersion !== 1) fail("$.conversation.irVersion", "1");
  if (!isRecord(conv.source)) fail("$.conversation.source", "object");
  const source = conv.source;
  const format = expectString(source.format, "$.conversation.source.format");
  if (!SOURCE_FORMATS.has(format)) fail("$.conversation.source.format", "known source format");
  const messages = expectArray(conv.messages, "$.conversation.messages").map((message, index) =>
    validateMessage(message, `$.conversation.messages[${index}]`),
  );
  if (messages.length > LIMITS.maxMessages) throw new InputLimitError("input-too-large","JSON message limit");
  let blocks = 0, cells = 0;
  for(const m of messages) walkBlocks(m.blocks,b=>{
    if (b.type==="table") for(const row of b.rows) cells+=row.cells.length;
    if(++blocks>LIMITS.maxBlocks || cells>LIMITS.maxTableCells) throw new InputLimitError("input-too-large","JSON document limit");
  });
  if (raw.schemaVersion !== 4)
    for (const m of messages)
      walkBlocks(m.blocks, (b) => {
        if (b.type === "semantic" && (b.layout || b.interaction?.version === 2))
          fail("$.schemaVersion", "4 for structured content");
      });
  let mapped: Identity | undefined;
  const diagnostics = validateDiagnostics(conv.diagnostics, "$.conversation.diagnostics");
  if (conv.identity !== undefined)
    try {
      mapped = validateIdentity(conv.identity, messages);
    } catch (error) {
      if (!(error instanceof InputLimitError) || error.code !== "identity-shape") throw error;
      diagnostics.push({
        code: "identity-reset",
        severity: "warning",
        count: 1,
        message: "Stale identity table discarded / 节点结构已变化，旧映射失效",
      });
    }
  return {
    format: "chat-exportable/conversation",
    schemaVersion: raw.schemaVersion,
    exportedAt,
    conversation: {
      irVersion: 1,
      ...(conv.lineage!==undefined?{lineage:expectArray(conv.lineage,"lineage").map((l,i)=>{
        if(i>=LIMITS.maxMessages*4||!isRecord(l)) fail("lineage","link");
        return {id:expectString(l.id,"id"),parent:expectOptionalString(l.parent,"parent"),...(l.active!==undefined?{active:expectBoolean(l.active,"active")}:{})};
      })}:{}),
      ...(mapped ? { identity: mapped } : {}),
      title: expectString(conv.title, "$.conversation.title"),
      source: {
        format: format as SourceInfo["format"],
        adapter: expectString(source.adapter, "$.conversation.source.adapter"),
        hasHtml: expectBoolean(source.hasHtml, "$.conversation.source.hasHtml"),
        hasText: expectBoolean(source.hasText, "$.conversation.source.hasText"),
        htmlChars: expectNumber(source.htmlChars, "$.conversation.source.htmlChars"),
        textChars: expectNumber(source.textChars, "$.conversation.source.textChars"),
        extractedAt: expectString(source.extractedAt, "$.conversation.source.extractedAt"),
      },
      messages,
      stats: validateStats(conv.stats, "$.conversation.stats"),
      diagnostics,
      createdAt: expectString(conv.createdAt, "$.conversation.createdAt"),
    },
  };
}
