import { buildConversation } from "./conversation";
import { DiagnosticsCollector } from "./diagnostics";
import { computeStats, deriveTitle, walkBlocks } from "./ir";
import { normalizeMessages } from "./normalize";
import { blocksToMarkdown } from "./serialize/toMarkdown";
import { analyze } from "./evidence";
import type { Conversation, Block, SemanticBlock } from "./types";

export type DraftMode = "text" | "html";
function models(doc: Conversation) {
  const all: NonNullable<SemanticBlock["interaction"]>[] = [];
  for (const m of doc.messages)
    walkBlocks(m.blocks, (b) => {
      if (b.type === "semantic" && b.interaction) all.push(b.interaction);
    });
  return all;
}

export function createDraft(original: Conversation) {
  const raw = Object.freeze({ ...original.source.raw });
  const protectedBlocks = new Map<string, Block>();
  const converted = !!raw.html || original.source.format === "conversation-json";
  function markdown(block: Block) {
    const text = blocksToMarkdown([block]);
    if (block.type !== "semantic") return text;
    const key = (String(protectedBlocks.size + 1) + "\n" + text).trimEnd();
    protectedBlocks.set(key, block);
    const fence = "~".repeat(
      1 + (text.match(/~+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 2),
    );
    return fence + "ce-preserve\n" + key + "\n" + fence;
  }
  const initial = converted
    ? original.messages.map((m) => m.blocks.map(markdown).join("\n\n")).join("\n\n---\n\n")
    : raw.text;
  const base = { text: initial.replace(/\r\n?/g, "\n"), html: raw.html.replace(/\r\n?/g, "\n") };
  const refs = (doc: Conversation) => analyze(doc).references.map((r) => [r.name, r.url]);
  const originalRefs = JSON.stringify(refs(original));
  function parse(mode: DraftMode, value: string, previous: Conversation, recoverLayout = true) {
    const result = buildConversation(
      { html: mode === "html" ? value : "", text: mode === "text" ? value : "" },
      { recoverLayout },
    );
    const current = result.conversation;
    const diagnostics = new DiagnosticsCollector();
    let conflict = false;
    // A validated JSON document may carry both the formula source and its rendered widget.
    // Preserve only one copy when reparsing that source recreates the same model.
    const rebuilt = models(current);
    if (converted && mode === "text") {
      const counts = new Map<string, number>();
      for (const m of current.messages)
        for (const b of m.blocks)
          if (b.type === "code" && b.lang === "ce-preserve")
            counts.set(b.code, (counts.get(b.code) ?? 0) + 1);
      const used = new Set<string>();
      for (const m of current.messages)
        m.blocks = m.blocks.map((b) => {
          if (b.type !== "code" || b.lang !== "ce-preserve") return b;
          const originalBlock = protectedBlocks.get(b.code);
          if (!originalBlock || counts.get(b.code) !== 1) {
            conflict = true;
            return b;
          }
          used.add(b.code);
          return structuredClone(originalBlock);
        });
      conflict ||= used.size !== protectedBlocks.size;
      if (rebuilt.length)
        for (const m of current.messages)
          m.blocks = m.blocks.filter(
            (b) =>
              b.type !== "semantic" ||
              !b.interaction ||
              rebuilt.includes(b.interaction) ||
              !rebuilt.some((model) => model.evidence === b.interaction?.evidence),
          );
      if (original.messages.length === 1 && current.messages.length === 1) {
        current.messages[0].role = original.messages[0].role;
        current.messages[0].roleLabel = original.messages[0].roleLabel;
      } else if (original.messages.length > 1 && current.messages.length === 1) {
        const parts: Block[][] = [[]];
        for (const b of current.messages[0].blocks) {
          if (b.type === "thematicBreak") parts.push([]);
          else parts[parts.length - 1].push(b);
        }
        if (parts.length === original.messages.length && parts.every((part) => part.length))
          current.messages = parts.map((blocks, i) => ({ ...original.messages[i], blocks }));
        else conflict = true;
      } else conflict = true;
      current.messages = normalizeMessages(current.messages, diagnostics);
      current.stats = computeStats(current.messages);
      current.title = deriveTitle(current.messages);
    }
    const before = models(previous);
    const after = models(current);
    for (const model of after) {
      const matches = before.filter((m) => m.evidence === model.evidence);
      if (matches.length === 1 && after.filter((m) => m.evidence === model.evidence).length === 1) {
        const prior = matches[0];
        const signature = (m: typeof model) =>
          JSON.stringify({
            ...m,
            loss: m.loss.replace(/^Edited \/ 用户修改 · /, ""),
            controls: m.controls.map((c) => ({ ...c, value: c.initial })),
          });
        if (signature(model) === signature(prior)) {
          model.loss = prior.loss;
          model.controls.forEach((c, i) => {
            c.value = prior.controls[i].value;
          });
          continue;
        }
      }
      conflict = true;
      if (!model.loss.startsWith("Edited / 用户修改"))
        model.loss = ("Edited / 用户修改 · " + model.loss).slice(0, 2048);
    }
    if (mode === "html" && original.source.raw.text) conflict = true;
    if (
      original.stats.mathCount > current.stats.mathCount ||
      original.stats.imageCount > current.stats.imageCount
    )
      conflict = true;
    conflict ||= before.length !== after.length || originalRefs !== JSON.stringify(refs(current));
    if (conflict)
      diagnostics.warn(
        "edit-conflict",
        "请核对引用、消息或交互映射，无法确认等价。 / Check references, messages or interactions.",
      );
    diagnostics.info("user-edited", "工作副本由用户修改 / User-edited working copy");
    current.source.adapter += " · edited";
    current.diagnostics.push(...diagnostics.list());
    return result;
  }
  return { raw, base, parse, converted, protectedBlocks };
}
