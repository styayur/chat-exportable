import { diagramFields } from "./geometry";
import { derived } from "./derived";
import { blocksToPlainText } from "./ir";
import { plainTextToBlocks } from "./adapters/plain";
import { acquire } from "./acquisition";
import { DiagnosticsCollector } from "./diagnostics";
import { attachEvidence, originalEvidence } from "./evidence";
import { identity, nodeEntries, reconcile } from "./identity";
import { applyTransaction, EditConflict } from "./transaction";
import { conversationToJson } from "./serialize/toJson";
import { LIMITS } from "./limits";
import type { Conversation, Message, Role } from "./types";

function edited(doc: Conversation, messages: Message[], title: string, preserve = true) {
  const result = derived(doc, messages, title);
  const diagnostics = new DiagnosticsCollector();
  if (preserve) {
    diagnostics.merge(doc.diagnostics);
    result.source = {
      ...doc.source,
      format: "conversation-json",
      adapter: doc.source.adapter.endsWith(" · edited")
        ? doc.source.adapter
        : doc.source.adapter + " · edited",
    };
    result.lineage = doc.lineage;
    attachEvidence(result, originalEvidence(doc));
    reconcile(doc, result);
  }
  diagnostics.info("user-edited", "Edited copy / 用户修改副本");
  result.diagnostics = diagnostics.list();
  conversationToJson(result, false);
  return result;
}
export function redact(doc: Conversation) {
  const clean = (s: string) =>
    s
      .replace(/[\w.+-]{1,64}@[\w.-]{1,200}\.[A-Za-z]{2,32}/g, "[email]")
      .replace(/(?:\+?\d[\s().-]?){7,18}\d/g, "[number]");
  const messages = doc.messages.map((m) => ({
    id: m.id,
    role: m.role,
    blocks: plainTextToBlocks(clean(blocksToPlainText(m.blocks)) || "[…]"),
  }));
  const result = edited(doc, messages, "Redacted", false);
  const d = new DiagnosticsCollector();
  d.warn(
    "redacted-copy",
    "Plain text, check for remaining personal details / 纯文本脱敏副本，请复核遗漏",
  );
  result.diagnostics.push(...d.list());
  return result;
}
export function mergeDocuments(docs: Conversation[], dedupe = false) {
  if (!docs.length) throw Error("Select documents / 请选择对话");
  const seen = new Set<string>();
  const messages: Message[] = [];
  let budget: number = LIMITS.maxJsonChars;
  for (const doc of docs)
    for (const m of doc.messages) {
      const key = JSON.stringify([m.role, m.roleLabel, m.blocks]);
      if (dedupe && seen.has(key)) continue;
      budget -= key.length;
      if (budget < 0) throw Error("Merge limit");
      seen.add(key);
      messages.push(m);
    }
  const merged = edited(docs[0], messages, docs[0].title, false);
  const lineage = docs.flatMap((doc, index) =>
    (doc.lineage ?? []).map((link) => ({
      ...link,
      id: index + "/" + link.id,
      ...(link.parent ? { parent: index + "/" + link.parent } : {}),
    })),
  );
  if (lineage.length) merged.lineage = lineage;
  conversationToJson(merged, false);
  return merged;
}
export function messageFields(doc: Conversation, index: number) {
  const message = doc.messages[index];
  return nodeEntries(doc).flatMap<{
    id: string;
    kind: string;
    text: string;
    revision: number;
    labelIndex?: number;
  }>((entry) => {
    const n = entry.node;
    if (!("type" in n)) return [];
    let root = entry.parent;
    while (root?.parent) {
      const parent = root.node;
      if ("type" in parent && parent.type === "semantic" && (parent.geometry || parent.interaction))
        return [];
      root = root.parent;
    }
    if (root?.node !== message) return [];
    if (
      n.type === "semantic" &&
      entry.kind === "semantic:diagram" &&
      n.geometry &&
      n.rule === "svg-primitives@1"
    )
      return diagramFields(n.geometry).labels.map((text, labelIndex) => ({
        id: entry.id,
        kind: "svg:text",
        text,
        revision: identity(doc).revision,
        labelIndex,
      }));
    const text =
      n.type === "text" || n.type === "inlineCode"
        ? n.value
        : n.type === "math" && !n.fallback
          ? n.tex
          : n.type === "code"
            ? n.code
            : undefined;
    return text === undefined
      ? []
      : [{ id: entry.id, kind: entry.kind, text, revision: identity(doc).revision }];
  });
}
export function editField(
  doc: Conversation,
  field: ReturnType<typeof messageFields>[number],
  text: string,
) {
  const change = applyTransaction(doc, {
    id: field.id,
    revision: field.revision,
    origin: "user",
    ...(field.labelIndex !== undefined
      ? { type: "updateDiagramLabel" as const, index: field.labelIndex }
      : field.kind === "inline:text"
        ? { type: "updateText" as const }
        : { type: "updateSource" as const }),
    text,
  });
  if (change.ambiguous) throw new EditConflict("Ambiguous node");
  change.after.title = doc.title;
  conversationToJson(change.after, false);
  return change;
}
export function richMessage(message: Message) {
  return message.blocks.some(
    (b) =>
      !(b.type === "paragraph" || b.type === "heading") ||
      b.children.some((c) => c.type !== "text" && c.type !== "break"),
  );
}
export function editMessage(
  doc: Conversation,
  index: number,
  role: Role,
  title: string,
  markdown?: string,
  move = 0,
) {
  const m = doc.messages[index];
  if (!m || !Number.isInteger(move) || !doc.messages[index + move] || !title.trim())
    throw Error("Check title or position / 请核对标题和位置");
  if (markdown !== undefined && richMessage(m))
    throw new EditConflict("Choose a field to preserve rich content / 请按节点修改富内容");
  if (markdown === undefined && !move && m.role === role && title.trim() === doc.title) return doc;
  const messages = doc.messages.slice();
  const blocks =
    markdown === undefined
      ? m.blocks
      : acquire({ text: markdown, html: "" }, { kind: "markdown" }).conversation.messages.flatMap(
          (m) => m.blocks,
        );
  const next = { ...m, blocks, role, ...(m.role === role ? {} : { roleLabel: undefined }) };
  messages.splice(index, 1);
  messages.splice(index + move, 0, next);
  return edited(doc, messages, title.trim());
}
