import { diagramFields } from "./geometry";
import { DiagnosticsCollector } from "./diagnostics";
import { identity, nodeEntries, reconcile, restoreIdentity } from "./identity";
import { attachEvidence, originalEvidence } from "./evidence";
import { computeStats, deriveTitle, inlineToPlainText } from "./ir";
import { formulas } from "./interaction/recover";
import { validateLayout, type Layout } from "./layout";
import { validateModel, type Component, compile } from "./interaction/runtime";
import { normalizeMessages } from "./normalize";
import { parseQuantity } from "./numeric";
import { sanitizeHref } from "./sanitize";
import { parseConversationJson } from "./serialize/toJson";
import { LIMITS } from "./limits";
import type { Block, Conversation, HeadingBlock, Inline } from "./types";

export type Operation =
  | { type: "insertNode"; message: string; index: number; block: Block }
  | { type: "deleteNode" }
  | { type: "moveNode"; index: number; section?: boolean }
  | { type: "updateText"; text: string }
  | { type: "updateSource"; text: string }
  | { type: "updateDiagramLabel"; index: number; text: string }
  | { type: "splitNode"; offset: number }
  | { type: "mergeNode"; next: string }
  | { type: "updateHeading"; level: HeadingBlock["level"] }
  | { type: "updateMetric"; label: string; quantity: string }
  | { type: "updateReference"; url: string; name?: string }
  | { type: "repairBinding"; declaration: string }
  | { type: "updateLayout"; layout: Layout }
  | { type: "updateComponent"; component: Component }
  | { type: "updateInteraction"; values: Record<string, number> };
export type Step = Operation & { id: string; revision: number; origin: "user" | "import" };
export class EditConflict extends Error {}
function requireEdit(value: unknown): asserts value {
  if (!value) throw new EditConflict("Invalid target or stale revision / 修改对象或版本冲突");
}
function text(value: string): Inline[] {
  requireEdit(typeof value === "string" && value.trim() && value.length <= LIMITS.maxTextChars);
  return [{ type: "text", value }];
}

export function recordChange(
  before: Conversation,
  after: Conversation,
  operation:
    | Step
    | { type: "replaceSource"; origin: "user"; from: number; removed: string; inserted: string },
  pairs = new Map<object, object>(),
  explicit = false,
  floor = 0,
) {
  const result = reconcile(before, after, pairs, explicit, floor);
  const affected = new Set(result.affected);
  if ("id" in operation) affected.add(operation.id);
  const version = identity(after).revision;
  const evidence = identity(before)
    .nodes.filter((n) => affected.has(n.id))
    .map((n) => ({ id: n.id, sources: n.sources }));
  return {
    operation,
    version,
    before,
    after,
    affected: [...affected],
    evidence,
    ambiguous: result.ambiguous,
  };
}

export function applyTransaction(doc: Conversation, step: Step, floor = 0) {
  requireEdit(
    identity(doc).revision === step.revision &&
      (step.origin === "user" || step.origin === "import"),
  );
  const entries = nodeEntries(doc);
  const target = entries.find((n) => n.id === step.id);
  requireEdit(target);
  const messages = structuredClone(doc.messages);
  const copy = { ...doc, messages };
  restoreIdentity(copy, identity(doc));
  const clones = nodeEntries(copy);
  const pairs = new Map<object, object>();
  entries.forEach(({ node }, i) => {
    pairs.set(clones[i].node, node);
  });
  const selected = clones[entries.indexOf(target)];
  // A diagram's label transcript is derived. Never let it contradict the drawing.
  for (let p = selected.parent; p; p = p.parent)
    if ("type" in p.node && p.node.type === "semantic" && p.node.geometry)
      throw new EditConflict("Read-only diagram transcript / 图形标注为只读");
  const node = selected.node;
  const parent = selected.parent?.node;
  const nested =
    parent && "type" in parent && parent.type === "semantic" && parent.layout ? parent : undefined;
  const msg = messages.find((m) => m === node || m.blocks.includes(node as Block)) ?? nested;
  const at = msg?.blocks.indexOf(node as Block) ?? -1;
  const diagnostics = new DiagnosticsCollector();
  // Formula text and its derived widget form a unit. Use draft.parse for
  // source edits in this dependency range so recovery runs again.
  if (step.type !== "updateInteraction") {
    let owner = selected.parent;
    while (owner && owner.kind !== "interaction" && !owner.kind.startsWith("message:")) {
      if ("type" in owner.node && owner.node.type === "semantic" && owner.node.interaction)
        throw new EditConflict("Edit the model declaration in source mode");
      owner = owner.parent;
    }
    for (const message of messages) {
      let start = 0;
      for (const [i, b] of message.blocks.entries()) {
        if (b.type === "heading") {
          start = i + 1;
          continue;
        }
        if (
          b.type !== "semantic" ||
          !b.interaction ||
          !["formula", "control + formula", "ce-interaction"].includes(b.source)
        )
          continue;
        const first = message.blocks[i - 1]?.type === "code" ? i - 1 : start;
        const targetIndex = message.blocks.findIndex(
          (item) => item === node || item === selected.parent?.node,
        );
        if (
          (targetIndex >= first && targetIndex <= i) ||
          (message === msg &&
            (step.type === "insertNode" || step.type === "moveNode") &&
            step.index > first &&
            step.index <= i)
        )
          throw new EditConflict("Edit the model declaration in source mode");
        start = i + 1;
      }
    }
  }
  const validIndex = (i: number, length: number) => Number.isInteger(i) && i >= 0 && i <= length;
  if (step.type === "insertNode") {
    const destination =
      "role" in node ||
      ("type" in node && node.type === "semantic" && node.layout && !node.layout.arrow)
        ? node
        : undefined;
    requireEdit(
      step.message === step.id &&
        validIndex(step.index, destination?.blocks.length ?? -1) &&
        destination,
    );
    // Treat even JS callers' inserted blocks like external JSON. Bound and validate
    // recursive structure before normalization, including SVG and model shape.
    const payload = JSON.stringify({
      format: "chat-exportable/conversation",
      schemaVersion: 4,
      exportedAt: doc.createdAt,
      conversation: {
        irVersion: 1,
        source: { ...doc.source, raw: undefined },
        title: "",
        stats: doc.stats,
        createdAt: doc.createdAt,
        diagnostics: [],
        messages: [{ id: "m1", role: "unknown", blocks: [step.block] }],
      },
    });
    requireEdit(payload.length <= LIMITS.maxTextChars);
    const inserted = normalizeMessages(
      parseConversationJson(payload).conversation.messages,
      diagnostics,
    );
    destination.blocks.splice(step.index, 0, ...inserted[0].blocks);
  } else if (step.type === "moveNode" || step.type === "deleteNode") {
    requireEdit(msg && at >= 0);
    let end = at + 1;
    if (step.type === "moveNode" && step.section) {
      requireEdit("type" in node && node.type === "heading");
      while (end < msg.blocks.length) {
        const b = msg.blocks[end];
        if (b.type === "heading" && b.level <= node.level) break;
        end++;
      }
    }
    const removed = msg.blocks.splice(at, end - at);
    if (step.type === "moveNode") {
      requireEdit(validIndex(step.index, msg.blocks.length));
      msg.blocks.splice(step.index, 0, ...removed);
    } else requireEdit(msg.blocks.length);
  } else {
    requireEdit("type" in node);
    switch (step.type) {
      case "updateDiagramLabel": {
        requireEdit(
          node.type === "semantic" &&
            node.rule === "svg-primitives@1" &&
            node.geometry &&
            node.blocks.length === 1,
        );
        const block = node.blocks[0];
        requireEdit(
          block.type === "paragraph" &&
            block.children.length === 1 &&
            block.children[0].type === "text",
        );
        const updated = diagramFields(node.geometry).replace(step.index, step.text);
        node.geometry = updated.geometry;
        block.children[0].value = updated.caption;
        break;
      }
      case "updateSource": {
        text(step.text);
        requireEdit(node.type === "math" || node.type === "code" || node.type === "inlineCode");
        if (node.type === "math") {
          requireEdit(step.text.length <= LIMITS.maxMathChars && !node.fallback);
          node.tex = step.text;
        } else if (node.type === "code") node.code = step.text;
        else node.value = step.text;
        break;
      }
      case "updateText":
        requireEdit(node.type === "text" || node.type === "paragraph" || node.type === "heading");
        if (node.type === "text") {
          text(step.text);
          node.value = step.text;
        } else {
          requireEdit(node.children.every((n) => n.type === "text"));
          node.children = text(step.text);
        }
        break;
      case "splitNode":
      case "mergeNode": {
        requireEdit(
          msg &&
            at >= 0 &&
            node.type === "paragraph" &&
            node.children.length === 1 &&
            node.children[0].type === "text",
        );
        const value = node.children[0].value;
        if (step.type === "splitNode") {
          requireEdit(
            validIndex(step.offset, value.length) &&
              !/[\uD800-\uDBFF]/.test(value[step.offset - 1] ?? ""),
          );
          node.children = text(value.slice(0, step.offset).trimEnd());
          msg.blocks.splice(at + 1, 0, {
            type: "paragraph",
            children: text(value.slice(step.offset).trimStart()),
          });
        } else {
          const next = msg.blocks[at + 1];
          requireEdit(
            next?.type === "paragraph" &&
              clones.find((n) => n.id === step.next)?.node === next &&
              next.children.every((n) => n.type === "text"),
          );
          node.children = text(value + " " + inlineToPlainText(next.children));
          msg.blocks.splice(at + 1, 1);
        }
        break;
      }
      case "updateHeading":
        requireEdit(
          node.type === "heading" &&
            Number.isInteger(step.level) &&
            step.level >= 1 &&
            step.level <= 6,
        );
        node.level = step.level;
        break;
      case "updateMetric":
        requireEdit(
          node.type === "paragraph" &&
            node.children.every((c) => c.type === "text") &&
            parseQuantity(step.quantity) &&
            /^[^:：\n]{1,72}$/.test(step.label),
        );
        node.children = text(step.label + ": " + step.quantity);
        break;
      case "updateReference": {
        const href = sanitizeHref(step.url);
        requireEdit(href && /^https?:/.test(href));
        if (node.type === "link") {
          node.href = href;
          if (step.name) node.children = text(step.name);
        } else {
          requireEdit(node.type === "paragraph" && node.children.every((c) => c.type === "text"));
          node.children = [
            { type: "link", href, children: text(step.name ?? inlineToPlainText(node.children)) },
          ];
          const parent = selected.parent?.node;
          if (
            parent &&
            "type" in parent &&
            parent.type === "semantic" &&
            parent.kind === "reference" &&
            !/\+\s*\d+$/.test(inlineToPlainText(node.children))
          ) {
            delete parent.missing;
            parent.level = "reconstructed";
          }
        }
        break;
      }
      case "updateLayout": {
        requireEdit(
          node.type === "semantic" && node.layout && !!node.layout.arrow === !!step.layout.arrow,
        );
        node.layout = structuredClone(validateLayout(step.layout));
        node.level = "reconstructed";
        break;
      }
      case "repairBinding": {
        requireEdit(
          node.type === "semantic" &&
            node.kind === "snapshot" &&
            (node.source === "numeric-group" ||
              node.source === "user-binding" ||
              (node.rule === "control-attributes@1" &&
                ["number", "range", "slider"].includes(node.source))),
        );
        const m = formulas(step.declaration);
        for (const c of m.controls) {
          const previous = node.interaction?.controls.find((p) => p.id === c.id);
          if (previous?.label) c.label = previous.label;
        }
        for (const o of m.outputs) {
          const previous = node.interaction?.outputs.find((item) => item.id === o.id);
          if (previous?.label) o.label = previous.label;
        }
        m.loss = "用户补充的公式，未验证原始行为 / User binding, original behavior unverified";
        node.interaction = m;
        node.source = "user-binding";
        node.level = "reconstructed";
        delete node.missing;
        diagnostics.info("binding-edited", m.loss);
        break;
      }
      case "updateComponent": {
        requireEdit(
          node.type === "semantic" &&
            node.interaction?.version === 2 &&
            step.component.version === 2,
        );
        const component = structuredClone(step.component);
        component.submitted = false;
        component.evidence = "User edit / 用户修订";
        node.interaction = validateModel(component);
        break;
      }
      case "updateInteraction": {
        requireEdit(node.type === "semantic" && node.interaction);
        for (const [name, value] of Object.entries(step.values)) {
          const c = node.interaction.controls.find((c) => c.id === name);
          requireEdit(c);
          c.value = value;
        }
        if (node.interaction.version === 2) node.interaction.submitted = false;
        compile(node.interaction)();
        break;
      }
      default:
        throw new EditConflict("Unknown operation");
    }
  }
  // Validate global counters after a structural change. Reject a lossy edit.
  requireEdit(JSON.stringify(messages).length <= LIMITS.maxHtmlChars * 4);
  const checked = normalizeMessages(messages, diagnostics);
  requireEdit(JSON.stringify(messages) === JSON.stringify(checked));
  diagnostics.merge(doc.diagnostics);
  diagnostics.info("user-edited", "Document transaction / 文档修订");
  copy.stats = computeStats(messages);
  copy.title = deriveTitle(messages);
  copy.diagnostics = diagnostics.list();
  return recordChange(doc, copy, step, pairs, true, floor);
}

export function createHistory(original: Conversation) {
  const snapshot = structuredClone(original);
  const source = originalEvidence(original);
  const start = structuredClone(identity(original));
  let current = original,
    high = start.next;
  const undo: Conversation[] = [],
    redo: Conversation[] = [];
  function replay(doc: Conversation, data = identity(doc)) {
    const next = structuredClone(doc);
    restoreIdentity(next, { ...data, revision: identity(current).revision + 1, next: high });
    attachEvidence(next, source);
    current = next;
    return current;
  }
  function swap(from: Conversation[], to: Conversation[]) {
    const other = from.pop();
    requireEdit(other);
    to.push(current);
    return replay(other);
  }
  function checkpoint() {
    undo.push(current);
    if (undo.length > 32) undo.shift();
    redo.length = 0;
  }
  return {
    get current() {
      return current;
    },
    apply(step: Step) {
      const change = applyTransaction(current, step, high);
      checkpoint();
      current = change.after;
      high = identity(current).next;
      return change;
    },
    undo: () => swap(undo, redo),
    redo: () => swap(redo, undo),
    reset() {
      checkpoint();
      return replay(snapshot, start);
    },
  };
}
