import { buildConversation } from "./conversation";
import { DiagnosticsCollector } from "./diagnostics";
import { LIMITS, InputLimitError } from "./limits";
import type { RawInput, Role, ParseResult } from "./types";

export const platforms = [
  "ChatGPT",
  "Claude",
  "Gemini",
  "DeepSeek",
  "Perplexity",
  "Qwen",
  "Kimi",
  "豆包",
  "Local",
] as const;
export type Platform = (typeof platforms)[number];
export type InputKind = "auto" | "plain" | "markdown" | "html" | "json";
export type AcquisitionOptions = NonNullable<Parameters<typeof buildConversation>[1]> & {
  platform?: Platform;
  kind?: InputKind;
};
export interface SourceAdapter {
  id: string;
  accepts: (value: Record<string, unknown>) => boolean;
  read: (value: Record<string, unknown>) => SourceDocument;
}
export interface SourceDocument {
  title: string;
  platform?: Platform;
  turns: { role: Role; text: string }[];
  links: { id: string; parent?: string; active?: boolean }[];
  omitted: number;
}
const string = (s: unknown) => (typeof s === "string" ? s : "");
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
function role(v: unknown): Role {
  switch (v) {
    case "user":
    case "human":
    case "USER":
    case "REQUEST":
      return "user";
    case "assistant":
    case "model":
    case "ASSISTANT":
    case "RESPONSE":
      return "assistant";
    case "system":
    case "tool":
      return v;
    default:
      return "unknown";
  }
}
function readTurns(v: Record<string, unknown>, platform?: Platform): SourceDocument {
  const doc: SourceDocument = {
    title: string(v.title) || string(v.name),
    platform,
    links: [],
    turns: [],
    omitted: 0,
  };
  const mapping = v.mapping;
  let messages = list(v.chat_messages ?? v.messages);
  if (record(mapping)) {
    const keys = Object.keys(mapping);
    if (keys.length > LIMITS.maxMessages * 4)
      throw new InputLimitError("too-many-messages", "Mapping limit");
    const active = new Set<string>();
    let cursor = string(v.current_node);
    const parents = new Set<string>();
    for (const key of keys) {
      const node = mapping[key];
      if (!record(node)) throw Error("Invalid mapping");
      const parent = string(node.parent);
      if (parent) parents.add(parent);
      doc.links.push({ id: key, ...(parent ? { parent } : {}) });
      const msg = node.message;
      if (record(msg) && record(msg.content) && Array.isArray(msg.content.fragments))
        doc.platform = "DeepSeek";
    }
    if (!cursor) {
      const leaves = keys.filter((key) => !parents.has(key));
      if (leaves.length === 1) cursor = leaves[0];
      else throw Error("Choose an explicit current_node / 缺少明确的当前分支");
    }
    messages = [];
    while (cursor) {
      const node = mapping[cursor];
      if (!Object.hasOwn(mapping, cursor) || !record(node) || active.has(cursor))
        throw Error("Broken branch / 分支无效");
      active.add(cursor);
      if (node.message) messages.push(node.message);
      cursor = string(node.parent);
    }
    for (const link of doc.links) link.active = active.has(link.id);
    messages.reverse();
  }
  if (messages.length > LIMITS.maxMessages)
    throw new InputLimitError("too-many-messages", "Message limit");
  for (const msg of messages) {
    if (!record(msg)) {
      doc.omitted++;
      continue;
    }
    const c = msg.content;
    const parts = record(c) ? list(c.parts ?? c.fragments) : list(c);
    let author = role(
      msg.sender ?? msg.role ?? (record(msg.author) ? msg.author.role : msg.author),
    );
    const text =
      string(msg.text) ||
      string(c) ||
      parts
        .map((part) => {
          if (typeof part === "string") return part;
          if (record(part)) {
            if (part.type === "REQUEST" || part.type === "RESPONSE") {
              if (author === "unknown") author = role(part.type);
              return string(part.content);
            }
            if (part.type === "text" || part.type === "output_text") return string(part.text);
          }
          doc.omitted++;
          return "";
        })
        .filter(Boolean)
        .join("\n");
    if (!record(mapping) && string(msg.uuid ?? msg.id)) {
      const parent = string(msg.parent_message_uuid ?? msg.parent);
      doc.links.push({ id: string(msg.uuid ?? msg.id), ...(parent ? { parent } : {}) });
    }
    if (list(msg.attachments).length || list(msg.files).length || list(msg.citations).length)
      doc.omitted++;
    if (!text.trim()) {
      doc.omitted++;
      continue;
    }
    doc.turns.push({ role: author, text });
  }
  if (!doc.turns.length) throw Error("No supported messages / 没有可读消息");
  return doc;
}
export const sourceAdapters: SourceAdapter[] = [
  { id: "mapping", accepts: (v) => record(v.mapping), read: (v) => readTurns(v, "ChatGPT") },
  {
    id: "claude",
    accepts: (v) => Array.isArray(v.chat_messages),
    read: (v) => readTurns(v, "Claude"),
  },
  {
    id: "messages",
    accepts: (v) => Array.isArray(v.messages),
    read: (v) =>
      readTurns(
        v,
        platforms.find((p) => v.platform === p),
      ),
  },
];
export function splitExport(text: string): RawInput[] {
  if (text.length > LIMITS.maxJsonChars) throw new InputLimitError("input-too-large", "JSON limit");
  const data = JSON.parse(text);
  const items = Array.isArray(data)
    ? data
    : record(data) && Array.isArray(data.conversations)
      ? data.conversations
      : [data];
  if (!items.length || items.length > LIMITS.maxQueueFiles)
    throw Error("Conversation count limit / 对话数量超限");
  return items.map((item) => ({ html: "", text: item === data ? text : JSON.stringify(item) }));
}
function detectPlatform(html: string) {
  const host = html
    .slice(0, 8192)
    .match(
      /(?:saved from url=\(\d+\)|<link [^>]{0,150}canonical[^>]{0,150}href=["'])https:\/\/([\w.-]+)\//i,
    )?.[1];
  const hosts = [
    "chatgpt.com",
    "claude.ai",
    "gemini.google.com",
    "chat.deepseek.com",
    "www.perplexity.ai",
    "chat.qwen.ai",
    "www.kimi.com",
    "www.doubao.com",
  ];
  if (host && hosts.includes(host)) return platforms[hosts.indexOf(host)];
  if (/<user-query\b/i.test(html) && /<model-response\b/i.test(html)) return "Gemini";
  return undefined;
}
export function acquire(raw: RawInput, opts: AcquisitionOptions = {}): ParseResult {
  const { kind = "auto" } = opts;
  let doc: SourceDocument | undefined;
  const text = raw.text;
  if (text.length > LIMITS.maxJsonChars || raw.html.length > LIMITS.maxHtmlChars)
    throw new InputLimitError("input-too-large", "Source limit");
  if (
    kind === "json" ||
    (!raw.html &&
      kind === "auto" &&
      /^\s*\{/.test(text) &&
      /"(mapping|chat_messages|messages)"\s*:/.test(text))
  ) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      if (kind === "json") throw Error("Invalid JSON");
    }
    if (record(data) && data.format !== "chat-exportable/conversation") {
      const adapter = sourceAdapters.find((a) => a.accepts(data as Record<string, unknown>));
      if (adapter) doc = adapter.read(data);
      else if (kind === "json") throw Error("Unsupported JSON / 未知格式");
    } else if (kind === "json" && !record(data)) throw Error("Select a conversation / 请选择对话");
  }
  const result = buildConversation(raw, { ...opts, sourceDoc: doc });
  const c = result.conversation;
  const platform = opts.platform ?? doc?.platform ?? detectPlatform(raw.html);
  if (platform) c.source.adapter = platform + " · " + c.source.adapter;
  const diagnostics = new DiagnosticsCollector();
  if (opts.platform)
    diagnostics.info("source-override", "User selected source / 手动指定来源", opts.platform);
  if (doc) {
    if (doc.omitted)
      diagnostics.warn(
        "source-omitted",
        "Missing or unsupported parts / 缺失或不支持的内容",
        String(doc.omitted),
      );
    if (doc.links.some((l) => l.active === false))
      diagnostics.info(
        "alternate-branches",
        "Showing active branch / 正文只显示当前分支，请保留原件",
      );
    c.lineage = doc.links;
  }
  c.diagnostics.push(...diagnostics.list());
  return result;
}
