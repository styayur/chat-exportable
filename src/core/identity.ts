import { analyze, attachEvidence, originalEvidence } from "./evidence";
import { inlineToPlainText } from "./ir";
import { InputLimitError } from "./limits";
import type { Block, Conversation, Inline, Message } from "./types";

export interface Identity {
  version: 1;
  revision: number;
  next: number;
  nodes: { id: string; kind: string; sources: number[] }[];
}
export interface Entry {
  node: Message | Block | Inline;
  kind: string;
  parent?: Entry;
  position: string;
  section?: Block;
}

// Preorder is a wire address for this revision only. IDs survive reordering.
function enumerate(messages: Message[]) {
  const entries: Entry[] = [];
  function add(entry: Entry) {
    if (entries.length >= 160000)
      throw new InputLimitError("identity-limit", "Node identity limit");
    entries.push(entry);
    return entry;
  }
  for (const message of messages) {
    const root = add({ node: message, kind: "message:" + message.role, position: message.id });
    let index = 0;
    function inline(items: Inline[], parent: Entry) {
      for (const node of items) {
        const entry = add({ node, kind: "inline:" + node.type, parent, position: parent.position });
        if ("children" in node) inline(node.children, entry);
      }
    }
    function blocks(items: Block[], parent: Entry) {
      let section: Block | undefined;
      for (const node of items) {
        if (node.type === "heading") section = node;
        const position = message.id + "/" + index++;
        const entry = add({
          node,
          kind: node.type === "semantic" ? "semantic:" + node.kind : node.type,
          parent,
          position,
          section,
        });
        if ("children" in node) inline(node.children, entry);
        if ("blocks" in node) blocks(node.blocks, entry);
        if (node.type === "list") for (const item of node.items) blocks(item.blocks, entry);
        if (node.type === "table")
          for (const row of node.rows) for (const cell of row.cells) blocks(cell.blocks, entry);
        if (node.type === "semantic") {
          if (node.interaction) add({ node, kind: "interaction", parent: entry, position });
          if (node.geometry) add({ node, kind: "geometry", parent: entry, position });
        }
      }
    }
    blocks(message.blocks, root);
  }
  return entries;
}
const records = new WeakMap<Conversation, Identity>();
export function validateIdentity(value: unknown, messages: Message[]): Identity {
  const fail = (): never => {
    throw new InputLimitError("identity-invalid", "Invalid node identities / 节点身份无效");
  };
  const v = value as Identity;
  const integer = (x: number) => Number.isSafeInteger(x) && x >= 0 && x < 2 ** 48;
  if (v?.version !== 1 || !integer(v.revision) || !integer(v.next) || !Array.isArray(v.nodes))
    return fail();
  const entries = enumerate(messages);
  if (entries.length !== v.nodes.length || entries.some((e, i) => v.nodes[i]?.kind !== e.kind))
    throw new InputLimitError("identity-shape", "Structure changed / 节点结构不同");
  const seen = new Set<string>();
  const nodes = entries.map(({ kind }, i) => {
    const n = v.nodes[i];
    if (
      !n ||
      n.kind !== kind ||
      typeof n.id !== "string" ||
      !/^n[1-9]\d{0,14}$/.test(n.id) ||
      Number(n.id.slice(1)) >= v.next ||
      seen.has(n.id) ||
      !Array.isArray(n.sources) ||
      n.sources.length > 8 ||
      n.sources.some((s) => !integer(s) || s >= 80000)
    )
      return fail();
    seen.add(n.id);
    return { kind, id: n.id, sources: n.sources.slice() };
  });
  return { version: 1, revision: v.revision, next: v.next, nodes };
}
export function restoreIdentity(doc: Conversation, value: Identity) {
  records.set(doc, validateIdentity(value, doc.messages));
}
export function identity(doc: Conversation): Identity {
  const existing = records.get(doc);
  if (existing) return existing;
  const entries = enumerate(doc.messages);
  const index = originalEvidence(doc);
  const anchors = new Map(
    analyze(doc, index).anchors.map((a) => [
      a.position,
      [...new Set([a.selected, a.line].filter((n): n is number => n !== undefined))],
    ]),
  );
  const controls = index.nodes.filter((n) => n.tag === "input" || n.attributes.role === "slider");
  const geometry = index.nodes.filter((n) => n.tag === "svg");
  const heads = new Map<string, number>();
  for (const n of index.nodes)
    if (n.tag === "line" && n.text) heads.set(n.text, (heads.get(n.text) ?? 0) + 1);
  const ids = new Map<Entry, number>();
  const nodes = entries.map((e, i) => {
    ids.set(e, i);
    const sources = anchors.get(e.position)?.slice() ?? [];
    if (
      e.kind === "interaction" &&
      "type" in e.node &&
      e.node.type === "semantic" &&
      e.node.interaction?.version === 2
    )
      for (const c of e.node.interaction.controls)
        for (const key of [c.prompt, ...c.labels]) {
          const matches = index.spans.get(key);
          if (matches?.length === 1 && sources.length < 8 && !sources.includes(matches[0]))
            sources.push(matches[0]);
        }
    if (e.kind === "geometry" && geometry.length === 1) sources.push(geometry[0].id);
    if (
      e.kind === "interaction" &&
      controls.length === 1 &&
      "type" in e.node &&
      e.node.type === "semantic" &&
      e.node.rule === "control-attributes@1"
    )
      sources.push(controls[0].id);
    if (
      e.kind === "interaction" &&
      "type" in e.node &&
      e.node.type === "semantic" &&
      e.node.interaction
    ) {
      for (const line of e.node.interaction.evidence.split("\n", 8)) {
        const candidates = index.spans.get(line.trim());
        if (
          sources.length < 8 &&
          candidates?.length === 1 &&
          heads.get(line) === 1 &&
          !sources.includes(candidates[0])
        )
          sources.push(candidates[0]);
      }
    }
    return { kind: e.kind, id: "n" + (i + 1), sources };
  });
  for (let i = entries.length - 1; i >= 0; i--) {
    const parent = entries[i].parent;
    if (parent) {
      const p = nodes[ids.get(parent) as number];
      if (p.sources.length < 8)
        p.sources = [...new Set([...nodes[i].sources, ...p.sources])].slice(0, 8);
    }
  }
  const data: Identity = { version: 1, next: entries.length + 1, revision: 0, nodes };
  records.set(doc, data);
  return data;
}
export function nodeEntries(doc: Conversation) {
  const data = identity(doc);
  return enumerate(doc.messages).map((entry, i) => ({ ...entry, ...data.nodes[i] }));
}

function textOf(e: Entry) {
  const n = e.node;
  return "type" in n && (n.type === "paragraph" || n.type === "heading" || n.type === "link")
    ? inlineToPlainText(n.children)
    : "";
}
function signature(entry: Entry) {
  const n = entry.node;
  if (!("type" in n)) return entry.kind + ":" + JSON.stringify(n.blocks);
  if (n.type === "semantic") {
    const m = n.interaction;
    return JSON.stringify([
      n.kind,
      n.rule,
      n.geometry,
      n.layout,
      n.blocks,
      m && [
        m.version === 2 ? m.kind : undefined,
        m.evidence,
        m.outputs,
        m.view,
        m.samples,
        m.controls.map((c) => ({ ...c, value: c.initial })),
      ],
    ]);
  }
  if (n.type === "heading") return JSON.stringify(n.children);
  return JSON.stringify(n);
}
function related(a: string, b: string) {
  if (!a || !b) return false;
  const min = Math.min(a.length, b.length);
  let start = 0,
    end = 0;
  while (start < min && a[start] === b[start]) start++;
  while (end < min - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return (start + end) * 2 >= Math.max(a.length, b.length);
}

// Pairs supplied by a typed step or the parser refer to verified operations.
// Full reparse uses unique candidates in matched containers. Never zip two
// occurrences of the same string by traversal order after a structural edit.
export function reconcile(
  before: Conversation,
  after: Conversation,
  pairs = new Map<object, object>(),
  explicit = false,
  floor = 0,
) {
  const prev = identity(before);
  const old = enumerate(before.messages),
    current = enumerate(after.messages);
  const index = new Map(old.map((e, i) => [e, i]));
  const byObject = new Map<object, Entry>();
  for (const e of old) if (!byObject.has(e.node)) byObject.set(e.node, e);
  const used = new Set<Entry>(),
    mapped = new Map<Entry, Entry>();
  const group = (entries: Entry[]) => {
    const result = new Map<Entry | undefined, Entry[]>();
    for (const e of entries) {
      let bucket = result.get(e.parent);
      if (!bucket) {
        bucket = [];
        result.set(e.parent, bucket);
      }
      bucket.push(e);
    }
    return result;
  };
  const left = group(old),
    right = group(current);
  let ambiguous = false;
  const touched = new Set<string>();
  function bind(e: Entry, prior?: Entry) {
    if (!prior || used.has(prior) || mapped.has(e) || e.kind !== prior.kind) return;
    mapped.set(e, prior);
    used.add(prior);
  }
  function match(a: Entry[], b: Entry[]) {
    for (const e of b) bind(e, byObject.get(pairs.get(e.node) ?? e.node));
    function unique(key: (entry: Entry) => string) {
      const pool = (items: Entry[], taken: { has(e: Entry): boolean }) => {
        const map = new Map<string, Entry | null>();
        for (const e of items)
          if (!taken.has(e)) {
            const k = key(e);
            if (k) map.set(k, map.has(k) ? null : e);
          }
        return map;
      };
      const src = pool(a, used),
        dst = pool(b, mapped);
      for (const [key, e] of dst) {
        const prior = src.get(key);
        if (e && prior) bind(e, prior);
      }
    }
    if (!explicit) {
      unique((e) => e.kind + ":" + signature(e));
      unique((e) => (e.kind.startsWith("message:") ? e.kind : ""));
      const sections = new Map<object, number>();
      for (const e of [...a, ...b])
        if (e.kind === "heading") {
          const oldIndex = index.get(mapped.get(e) ?? e);
          if (oldIndex !== undefined) sections.set(e.node, oldIndex);
        }
      unique((e) =>
        e.section && sections.has(e.section)
          ? sections.get(e.section) + ":" + e.kind + ":" + signature(e)
          : "",
      );
      const from = a.filter((e) => !used.has(e)),
        to = b.filter((e) => !mapped.has(e));
      if (from.length === 1 && to.length === 1 && related(textOf(from[0]), textOf(to[0])))
        bind(to[0], from[0]);
      if (
        from.length === 1 &&
        to.length === 2 &&
        textOf(from[0]) &&
        textOf(from[0]) === [...to].map(textOf).join(" ")
      )
        bind(to[0], from[0]);
      if (
        from.length === 2 &&
        to.length === 1 &&
        textOf(to[0]) &&
        textOf(to[0]) === from.map(textOf).join(" ")
      )
        bind(to[0], from[0]);
      if (from.length && to.length) {
        const keys = new Set(from.map(signature));
        if (to.some((e) => keys.has(signature(e)))) ambiguous = true;
      }
    }
    for (const e of b) {
      const prior = mapped.get(e);
      if (!prior) continue;
      const aa = left.get(prior),
        bb = right.get(e);
      if (!aa || !bb) continue;
      if (
        !e.kind.startsWith("message:") &&
        aa.length === bb.length &&
        (explicit || e.node === prior.node || signature(e) === signature(prior))
      )
        for (let i = 0; i < aa.length; i++) {
          const mappedNode = pairs.get(bb[i].node);
          if (
            !explicit ||
            mappedNode === aa[i].node ||
            bb[i].kind === "interaction" ||
            bb[i].kind === "geometry"
          )
            bind(bb[i], aa[i]);
        }
      match(aa, bb);
    }
  }
  match(left.get(undefined) ?? [], right.get(undefined) ?? []);
  let next = Math.max(prev.next, floor);
  const nodes = current.map((e) => {
    const prior = mapped.get(e);
    if (!prior) {
      const id = "n" + next++;
      touched.add(id);
      return { kind: e.kind, id, sources: [] };
    }
    const i = index.get(prior) as number;
    const row = prev.nodes[i];
    if (
      e.node !== prior.node &&
      (e.kind.startsWith("message:") || signature(e) !== signature(prior))
    )
      touched.add(row.id);
    return row;
  });
  for (const [e, i] of index) if (!used.has(e)) touched.add(prev.nodes[i].id);
  records.set(after, { version: 1, next, revision: prev.revision + 1, nodes });
  attachEvidence(after, originalEvidence(before));
  return { ambiguous, affected: [...touched] };
}
