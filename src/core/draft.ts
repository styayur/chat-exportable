import { formulas } from "./interaction/recover";
import { InputLimitError, LIMITS } from "./limits";
import { buildConversation } from "./conversation";
import { DiagnosticsCollector } from "./diagnostics";
import { computeStats, deriveTitle } from "./ir";
import { normalizeMessages } from "./normalize";
import { blocksToMarkdown } from "./serialize/toMarkdown";
import { analyze, originalEvidence } from "./evidence";
import { identity, nodeEntries } from "./identity";
import { difference, localParse } from "./incremental";
import { recordChange } from "./transaction";
import type { Conversation, Block, SemanticBlock } from "./types";

export type DraftMode = "text" | "html";

function models(doc: Conversation) {
  const result = new Map<string, NonNullable<SemanticBlock["interaction"]>>();
  for (const entry of nodeEntries(doc)) {
    const b = entry.node;
    if (entry.kind === "interaction" && "type" in b && b.type === "semantic" && b.interaction)
      result.set(entry.id, b.interaction);
  }
  return result;
}
function fence(lang: string, content: string) {
  const delimiter = "~".repeat(
    1 + (content.match(/~+/g) ?? []).reduce((m, r) => Math.max(m, r.length), 2),
  );
  return delimiter + lang + "\n" + content + "\n" + delimiter;
}

export function createDraft(original: Conversation) {
  const raw = Object.freeze({ ...original.source.raw });
  const dependencies = new Map<string, string>();
  for (const message of original.messages) {
    const blocks = message.blocks;
    let start = -1;
    for (const [i, b] of blocks.entries()) {
      if (b.type === "heading") start = -1;
      if (b.type !== "semantic") continue;
      if (b.rule === "control-attributes@1" && !b.interaction && start < 0) start = i;
      if (b.source === "control + formula" && b.interaction && start >= 0) {
        const signature = blocksToMarkdown(blocks.slice(start, i));
        dependencies.set(b.interaction.evidence, signature);
        start = -1;
      }
    }
  }
  const protectedBlocks = new Map<string, SemanticBlock>();
  const legacy = new Map<string, SemanticBlock>();
  const converted =
    !!raw.html ||
    original.source.format === "conversation-json" ||
    original.messages.some((m) =>
      m.blocks.some((b) => b.type === "semantic" && (b.layout || b.interaction?.version === 2)),
    );
  originalEvidence(original);
  const ids = new Map<object, string>();
  for (const e of nodeEntries(original)) if (!ids.has(e.node)) ids.set(e.node, e.id);
  const turns = new Map(original.messages.map((m) => [ids.get(m), m]));
  let high = identity(original).next;
  function markdown(block: Block) {
    if (block.type !== "semantic") return blocksToMarkdown([block]);
    const key = ids.get(block) as string;
    legacy.set((String(legacy.size + 1) + "\n" + blocksToMarkdown([block])).trimEnd(), block);
    protectedBlocks.set(key, block);
    // Only expose editable child content. State, geometry and provenance stay
    // outside the source text. No executable or arbitrary JSON payload here.
    return fence(
      "ce-node",
      (
        key +
        "\n" +
        (block.layout || block.interaction?.version === 2
          ? blocksToMarkdown([block])
          : blocksToMarkdown(block.blocks))
      ).trimEnd(),
    );
  }
  const initial = converted
    ? original.messages
        .map((m) =>
          [
            ...(original.messages.length > 1 ? [fence("ce-message", ids.get(m) as string)] : []),
            ...m.blocks.map(markdown),
          ].join("\n\n"),
        )
        .join("\n\n")
    : raw.text;
  const base = { text: initial.replace(/\r\n?/g, "\n"), html: raw.html.replace(/\r\n?/g, "\n") };
  const refs = (doc: Conversation) =>
    analyze(doc)
      .references.map((r) => JSON.stringify([r.name, r.url]))
      .sort();
  const originalRefs = JSON.stringify(refs(original));
  function parse(mode: DraftMode, value: string, previous: Conversation, recoverLayout = true) {
    const start = performance.now();
    const prior = previous === original ? base[mode] : previous.source.raw[mode];
    const delta = difference(prior, value);
    const local =
      !converted && mode === "text" && recoverLayout ? localParse(previous, value) : undefined;
    const result =
      local?.result ??
      buildConversation(
        { html: mode === "html" ? value : "", text: mode === "text" ? value : "" },
        { recoverLayout },
      );
    const current = result.conversation;
    const diagnostics = new DiagnosticsCollector();
    let conflict = false;
    const pairs = local?.pairs ?? new Map<object, object>();
    if (converted && mode === "text") {
      const seen = new Set<string>(),
        usedTurns = new Set<string>();
      const priorNodes = new Map(nodeEntries(previous).map((e) => [e.id, e.node]));
      const roots = new Map<Block, object>();
      const restored = new Set<Block>();
      let remaining = LIMITS.maxHtmlChars as number;
      const sizes = new Map<Block, number>();
      const parts: typeof current.messages = [];
      for (const m of current.messages) {
        let part: typeof m | undefined;
        for (const b of m.blocks) {
          if (b.type === "code" && b.lang === "ce-message") {
            const template = turns.get(b.code);
            if (template && !usedTurns.has(b.code)) {
              usedTurns.add(b.code);
              part = { ...template, blocks: [] };
              parts.push(part);
              continue;
            }
            conflict = true;
          }
          if (!part) {
            part = { ...(original.messages.length === 1 ? original.messages[0] : m), blocks: [] };
            parts.push(part);
          }
          if (b.type !== "code" || (b.lang !== "ce-node" && b.lang !== "ce-preserve")) {
            part.blocks.push(b);
            continue;
          }
          const old = b.lang === "ce-preserve" ? legacy.get(b.code) : undefined;
          const key = old ? (ids.get(old) as string) : b.code.split("\n", 1)[0];
          const template = old ?? (b.lang === "ce-node" ? protectedBlocks.get(key) : undefined);
          if (!template) {
            conflict = true;
            part.blocks.push(b);
            continue;
          }
          if (!sizes.has(template)) sizes.set(template, JSON.stringify(template).length);
          remaining -= sizes.get(template) ?? 0;
          if (remaining < 0)
            throw new InputLimitError(
              "input-too-large",
              "Expanded draft exceeds the document limit",
            );
          const copy = structuredClone(template);
          const content = b.code.slice(key.length + 1);
          const structured = template.layout || template.interaction?.version === 2;
          const protectedContent = template.kind === "figure" || template.kind === "diagram";
          if (
            !old &&
            content !== blocksToMarkdown(structured ? [template] : template.blocks).trimEnd()
          ) {
            if (structured || protectedContent)
              throw new InputLimitError(
                "component-edit",
                "Use the component editor / 请使用组件编辑器修改此区块",
              );
            // An opaque model cannot be rebound to changed child evidence.
            conflict = true;
            if (!content) {
              part.blocks.push(b);
              continue;
            }
            const children = buildConversation(
              { text: content, html: "" },
              { recoverLayout: false },
            ).conversation;
            diagnostics.merge(children.diagnostics);
            const blocks = children.messages.flatMap((message) => message.blocks);
            if (
              !["metric", "grid", "comparison", "reference"].includes(copy.kind) ||
              blocks.some((c) => c.type !== "paragraph")
            ) {
              part.blocks.push(...blocks);
              continue;
            }
            copy.blocks = blocks;
            copy.level = "reconstructed";
            if (
              copy.kind === "reference" &&
              blocks.every(
                (c) => c.type === "paragraph" && c.children.some((n) => n.type === "link"),
              )
            ) {
              delete copy.missing;
            }
          }
          if (seen.has(key)) conflict = true;
          else {
            seen.add(key);
            const oldNode = priorNodes.get(key);
            if (oldNode) roots.set(copy, oldNode);
          }
          restored.add(copy);
          part.blocks.push(copy);
        }
      }
      conflict ||= seen.size !== protectedBlocks.size || parts.length !== original.messages.length;
      // A formula source is authoritative. A stale derived widget must never
      // survive a changed formula, even if the source no longer validates.
      for (const part of parts) {
        let firstControl = -1;
        part.blocks = part.blocks.filter((b, i) => {
          if (b.type === "heading") firstControl = -1;
          if (
            b.type === "semantic" &&
            b.rule === "control-attributes@1" &&
            !b.interaction &&
            firstControl < 0
          )
            firstControl = i;
          if (!restored.has(b) || b.type !== "semantic" || !b.interaction) return true;
          const generated = part.blocks.some(
            (other) =>
              other !== b &&
              !restored.has(other) &&
              other.type === "semantic" &&
              other.interaction?.evidence === b.interaction?.evidence,
          );
          if (generated) return false;
          if (b.source === "control + formula" && firstControl >= 0) {
            const signature = blocksToMarkdown(part.blocks.slice(firstControl, i));
            firstControl = -1;
            if (signature && signature === dependencies.get(b.interaction.evidence)) {
              try {
                b.interaction = formulas(b.interaction.evidence);
                return true;
              } catch {
                conflict = true;
              }
            }
          }
          if (["ce-interaction", "formula", "control + formula"].includes(b.source)) {
            conflict = true;
            return false;
          }
          return true;
        });
      }
      current.messages = normalizeMessages(parts, diagnostics);
      for (const [i, m] of current.messages.entries()) {
        const part = parts[i];
        const origin = original.messages.find((o) => o.id === part.id);
        const priorMessage = origin && priorNodes.get(ids.get(origin) as string);
        if (priorMessage && part.role === origin?.role && parts.length === original.messages.length)
          pairs.set(m, priorMessage);
        if (m.blocks.length === part.blocks.length)
          m.blocks.forEach((b, j) => {
            const prior = roots.get(part.blocks[j]);
            if (prior) pairs.set(b, prior);
          });
      }
      current.stats = computeStats(current.messages);
      current.title = deriveTitle(current.messages);
    }
    const transaction = recordChange(
      previous,
      current,
      { type: "replaceSource", origin: "user", ...delta },
      pairs,
      false,
      high,
    );
    high = identity(current).next;
    conflict ||= transaction.ambiguous;
    if (!local) {
      const before = models(previous),
        after = models(current);
      for (const [id, model] of after) {
        const prior = before.get(id);
        const signature = (m: typeof model) =>
          JSON.stringify({
            ...m,
            submitted: undefined,
            loss: m.loss.replace(/^Edited \/ 用户修改 · /, ""),
            controls: m.controls.map((c) => ({ ...c, value: c.initial })),
          });
        if (prior && signature(model) === signature(prior)) {
          model.loss = prior.loss;
          if (model.version === 2 && prior.version === 2) model.submitted = prior.submitted;
          model.controls.forEach((c, i) => {
            c.value = prior.controls[i].value;
          });
        } else {
          conflict = true;
          diagnostics.info(
            "interaction-edited",
            "User-supplied or changed interaction / 用户补充或修改交互",
            id,
          );
        }
      }
      if (mode === "html" && raw.text) conflict = true;
      conflict ||=
        original.stats.mathCount > current.stats.mathCount ||
        original.stats.imageCount > current.stats.imageCount ||
        before.size !== after.size ||
        originalRefs !== JSON.stringify(refs(current));
    }
    if (conflict)
      diagnostics.warn(
        "edit-conflict",
        "请核对引用、消息或交互映射，无法确认等价。 / Check references, messages or interactions.",
      );
    diagnostics.info("user-edited", "工作副本由用户修改 / User-edited working copy");
    current.source.adapter += " · edited";
    current.diagnostics.push(...diagnostics.list());
    result.timings.totalMs = performance.now() - start;
    return { ...result, transaction, patch: local?.patch };
  }
  return { raw, base, parse, converted, protectedBlocks };
}
