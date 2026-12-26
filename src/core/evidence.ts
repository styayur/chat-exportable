import { parseHtmlDocument } from "./adapters/html";
import { inlineToPlainText, walkBlocks } from "./ir";
import {
  sourceLabel,
  complementary,
  parseQuantity,
  metricLine,
  metricHeading,
  type Quantity,
} from "./numeric";
import { LIMITS, InputLimitError } from "./limits";
import { sanitizeHref } from "./sanitize";
import type { Conversation, Block, Inline, RawInput } from "./types";

export interface SourceNode {
  id: number;
  parent?: number;
  previous?: number;
  tag: string;
  attributes: Record<string, string>;
  text?: string;
  offset?: number;
}
const fields =
  /^(?:aria-[\w-]+|role|data-(?:message-author-role|message-id|testid|author|role|d-(?:component|direction|align|justify|has-border|weight|size)|w-component|layout|card|question|quiz|variable|unit|chart)|type|name|required|for|lang|dir|id|href|checked|selected|step|min|max|d|viewBox|width|height|x|y|cx|cy|r|points|transform)$/;
export function sourceIndex(raw: RawInput, doc?: Document, elements?: Map<number, Element>) {
  if (raw.html.length > LIMITS.maxHtmlChars || raw.text.length > LIMITS.maxTextChars)
    throw new InputLimitError("input-too-large", "Source index limit");
  const nodes: SourceNode[] = [];
  const spans = new Map<string, number[]>();
  let truncated = false;
  function record(key: string, id: number) {
    const list = spans.get(key) ?? [];
    if (list.length < 32) list.push(id);
    else truncated = true;
    spans.set(key, list);
  }
  if (raw.html) {
    doc ??= parseHtmlDocument(raw.html);
    const ids = new WeakMap<Node, number>();
    const tree = doc.createTreeWalker(doc.body, 5);
    for (let item = tree.nextNode(); item; item = tree.nextNode()) {
      if (nodes.length >= 40000) {
        truncated = true;
        break;
      }
      const id = nodes.length;
      ids.set(item, id);
      const attributes: Record<string, string> = {};
      const node: SourceNode = {
        id,
        parent: item.parentNode ? ids.get(item.parentNode) : undefined,
        previous: item.previousSibling ? ids.get(item.previousSibling) : undefined,
        tag: item.nodeName.toLowerCase(),
        attributes,
      };
      if (item.nodeType === 1) {
        const element = item as Element;
        elements?.set(id, element);
        for (const a of Array.from(element.attributes)) {
          if (a.name === "href") {
            const safe = sanitizeHref(a.value);
            if (safe) {
              attributes.href = safe;
              record(safe, id);
            }
          } else if (
            fields.test(a.name) ||
            (a.name === "value" && element.matches("input[type=number],input[type=range]"))
          )
            attributes[a.name] = a.value;
        }
      } else {
        node.text = item.nodeValue ?? "";
        if (node.text.trim()) record(node.text.trim(), id);
      }
      nodes.push(node);
    }
  }
  let offset = 0;
  for (const line of raw.text.split("\n", 40001)) {
    if (nodes.length >= 80000 || (nodes.length >= 40000 && !raw.html)) {
      truncated = true;
      break;
    }
    const id = nodes.length;
    nodes.push({ id, tag: "line", text: line, offset, attributes: {} });
    const key = line.replace(/^#{1,6}\s+/, "").trim();
    if (key) {
      record(key, id);
      const plain =
        key.length > 8192 || !/[~_*\[]/.test(key)
          ? key
          : key.replace(/\*\*|__|~~/g, "").replace(/\[([^\]]{1,256})\]\(([^)]{1,4096})\)/g, "$1");
      if (plain !== key) record(plain, id);
    }
    offset += line.length + 1;
  }
  if (offset < raw.text.length) truncated = true;
  return { nodes, spans, truncated };
}

// Tied to the source index, which is shared across revisions but never serialized.
const captures = new WeakMap<object, Readonly<RawInput> | null>();
const evidence = new WeakMap<Conversation, ReturnType<typeof sourceIndex>>();
export function attachEvidence(doc: Conversation, index: ReturnType<typeof sourceIndex>) {
  if (!captures.has(index)) captures.set(index, Object.freeze({ ...doc.source.raw }));
  evidence.set(doc, index);
}
export function originalEvidence(doc: Conversation) {
  let source = evidence.get(doc);
  if (!source) {
    source = sourceIndex(doc.source.raw);
    attachEvidence(doc, source);
  }
  return source;
}

export function sections(doc: Conversation) {
  const tree: { id: string; level: number; title: string; parent?: string }[] = [];
  const stack: typeof tree = [];
  let n = 0;
  for (const message of doc.messages) {
    stack.length = 0;
    const excluded = new WeakSet<Block>();
    for (const block of message.blocks) {
      if (
        block.type === "list" ||
        block.type === "table" ||
        block.type === "blockquote" ||
        (block.type === "semantic" && !["columns", "details", "layout"].includes(block.kind))
      )
        walkBlocks([block], (child) => {
          if (child.type === "heading") excluded.add(child);
        });
    }
    walkBlocks(message.blocks, (b) => {
      if (b.type !== "heading") return;
      const id = "ce-h-" + ++n;
      const title = inlineToPlainText(b.children).trim();
      if (!title || excluded.has(b) || metricHeading(title)) return;
      while (stack.length && stack[stack.length - 1].level >= b.level) stack.pop();
      const entry = { id, title, level: b.level, parent: stack.at(-1)?.id };
      stack.push(entry);
      tree.push(entry);
    });
  }
  return tree;
}
export interface Reference {
  name: string;
  position: string;
  url?: string;
  doi?: string;
  title?: string;
  author?: string;
  year?: string;
  publisher?: string;
  additional: number;
  missing: boolean;
  verification: "unchecked";
}
function links(nodes: Inline[], visit: (name: string, url: string, title?: string) => void) {
  for (const node of nodes) {
    if (node.type === "link") {
      const url = sanitizeHref(node.href);
      if (url) visit(inlineToPlainText(node.children), url, node.title);
    } else if ("children" in node) links(node.children, visit);
  }
}
// Group-level evidence complements the historical per-link Reference API.
// Recompute it from validated IR, never trust an imported analysis object.
export interface Citation {
  position: string;
  name: string;
  total: number;
  missingCount: number;
  urls: string[];
  rule: string;
  status: "linked" | "partial" | "label" | "unresolved";
}
export function citationEvidence(b: { blocks: Block[]; rule: string }, position: string): Citation {
  const urls = new Set<string>();
  let name = "";
  walkBlocks(b.blocks, (child) => {
    if (child.type !== "heading" && child.type !== "paragraph") return;
    name ||= inlineToPlainText(child.children).trim();
    links(child.children, (_, url) => urls.add(url));
  });
  const extra = Number(/\+\s*(\d{1,3})$/.exec(name)?.[1] ?? 0);
  const total = Math.max(1 + extra, urls.size);
  const missingCount = total - urls.size;
  return {
    position,
    name,
    rule: b.rule,
    urls: [...urls],
    total,
    missingCount,
    status: !missingCount ? "linked" : urls.size ? "partial" : name ? "label" : "unresolved",
  };
}

export function readingEvidence(doc: Conversation) {
  const citations: Citation[] = [];
  const structures: {
    position: string;
    role: string;
    rule: string;
    level: string;
    kind: string;
    reason?: string;
  }[] = [];
  let unknown = 0,
    partial = 0,
    exact = 0,
    reconstructed = 0;
  for (const m of doc.messages) {
    let index = 0;
    walkBlocks(m.blocks, (b) => {
      const position = m.id + "/" + index++;
      if (b.type === "paragraph" || b.type === "heading") {
        const visit = (nodes: Inline[]) => {
          for (const node of nodes) {
            if (node.type === "emphasis" && node.citation)
              citations.push(
                citationEvidence(
                  {
                    rule: "inline-source@1",
                    blocks: [{ type: "paragraph", children: node.children }],
                  },
                  position,
                ),
              );
            else if ("children" in node) visit(node.children);
          }
        };
        visit(b.children);
      }
      if (b.type !== "semantic") return;
      if (b.kind === "reference") citations.push(citationEvidence(b, position));
      if (b.rule === "unknown-component@1") unknown++;
      if (b.level === "partial") partial++;
      else if (b.level === "exact") exact++;
      else reconstructed++;
      const reason = b.missing || b.layout?.note || b.interaction?.loss;
      structures.push({
        position,
        role: m.role,
        rule: b.rule,
        level: b.level,
        kind: b.layout?.kind ?? b.kind,
        ...(reason ? { reason } : {}),
      });
    });
  }
  const missingCount = citations.reduce((n, c) => n + c.missingCount, 0);
  return { citations, structures, missingCount, unknown, exact, reconstructed, partial };
}

export function analyze(doc: Conversation, source?: ReturnType<typeof sourceIndex>) {
  const references: Reference[] = [];
  const metrics: {
    position: string;
    rows: { label: string; quantity: Quantity }[];
    notes: string[];
    percentSum?: number;
  }[] = [];
  const edges: { from: string; to: string; relation: string; weight: number }[] = [];
  const anchors: { position: string; nodes: number[]; selected?: number; line?: number }[] = [];
  const claimed = new Set<number>();
  let cursor = -1;
  function locate(text: string, block: Block, position: string) {
    if (!source) return;
    const urls = new Set<string>();
    if (block.type === "paragraph" || block.type === "heading")
      links(block.children, (_, url) => urls.add(url));
    const ids = new Set(source.spans.get(text) ?? []);
    for (const url of urls) for (const id of source.spans.get(url) ?? []) ids.add(id);
    // Exact URL/heading and structural matches outrank proximity. Conflicting links are vetoed.
    const candidates = Array.from(ids, (id) => {
      const node = source.nodes[id];
      const parent = node.parent === undefined ? undefined : source.nodes[node.parent];
      const link = node.attributes.href ?? parent?.attributes.href;
      const structure = block.type === "heading" && parent?.tag === "h" + block.level;
      const weight =
        link && urls.size && !urls.has(link)
          ? 0
          : link && urls.has(link)
            ? 100
            : structure
              ? 95
              : node.text?.trim() === text
                ? 80
                : 65;
      return {
        id,
        weight,
        channel: node.tag === "line" ? "text" : "html",
        distance: id > cursor ? id - cursor : Infinity,
      };
    }).filter((c) => c.weight > 0 && !claimed.has(c.id));
    candidates.sort((a, b) => b.weight - a.weight || a.distance - b.distance);
    const best = candidates[0];
    const line = candidates.find((c) => c.channel === "text");
    if (best) {
      claimed.add(best.id);
      if (line) claimed.add(line.id);
      cursor = best.id;
      edge(position, "source/" + best.id, "candidate", best.weight);
    }
    anchors.push({ position, nodes: [...ids], selected: best?.id, line: line?.id });
  }
  const edge = (from: string, to: string, relation: string, weight = 100) =>
    edges.push({ from, to, relation, weight });
  for (const message of doc.messages) {
    let index = 0;
    let previous = "";
    const insideReference = new WeakSet<Block>();
    walkBlocks(message.blocks, (b) => {
      const position = message.id + "/" + index++;
      if (b.type === "semantic") {
        if (b.kind === "reference") walkBlocks(b.blocks, (child) => insideReference.add(child));
        if (b.interaction) {
          for (const c of b.interaction.controls) edge(position, position + "/" + c.id, "control");
          for (const o of b.interaction.outputs) {
            const key = position + "/" + o.id;
            edge(position, key, "output");
            const visit = (expr: typeof o.expr) => {
              if (typeof expr === "string") edge(position + "/" + expr, key, "operand", 90);
              if (Array.isArray(expr)) for (let i = 1; i < expr.length; i++) visit(expr[i]);
            };
            if (o.expr !== undefined) visit(o.expr);
          }
        }
        if (["grid", "metric", "comparison"].includes(b.kind)) {
          const rows: { label: string; quantity: Quantity }[] = [];
          const notes: string[] = [];
          const text = b.blocks.flatMap((child) =>
            child.type === "paragraph" ? inlineToPlainText(child.children).split("\n") : [],
          );
          for (let i = 0; i < text.length; i++) {
            const line = text[i].trim();
            const row = metricLine(line);
            const quantity = parseQuantity(text[i + 1]);
            if (quantity && !quantity.unit) {
              const unit = line.match(/\/\s*([a-zA-Zµμ°℃%²³]{1,12})$/)?.[1];
              if (unit) quantity.unit = unit;
            }
            if (row) rows.push(row);
            else if (quantity && !parseQuantity(line)) {
              rows.push({ label: line, quantity });
              i++;
            } else notes.push(line);
          }
          if (rows.length) {
            const percentages = rows.filter(
              (r) =>
                r.quantity.unit === "%" &&
                !r.quantity.relation &&
                !r.quantity.operator.match(/[<>≥≤]/) &&
                r.quantity.value >= 0,
            );
            const total = percentages.reduce((sum, row) => sum + row.quantity.value, 0);
            metrics.push({
              position,
              rows,
              notes,
              ...(percentages.length === 2 &&
              total === 100 &&
              complementary(percentages[0].label, percentages[1].label) &&
              !notes.some((note) => /不宜|口径不同|different bases/i.test(note))
                ? { percentSum: total }
                : {}),
            });
            for (const [n, row] of rows.entries()) {
              const key = position + "/" + n;
              edge(key + "/label", key + "/value", "metric", b.level === "exact" ? 100 : 80);
              if (row.quantity.unit) edge(key + "/value", row.quantity.unit, "unit");
            }
          }
        }
      }
      if (b.type !== "paragraph" && b.type !== "heading" && b.type !== "math" && b.type !== "code")
        return;
      const text = (
        b.type === "math" ? b.tex : b.type === "code" ? b.code : inlineToPlainText(b.children)
      ).trim();
      if (source) locate(text, b, position);
      if (b.type !== "paragraph" && b.type !== "heading") return;
      let count = 0;
      const authorYear = /^(.{1,100}?)\s*[(（](\d{4})[)）][.:：。]?\s*(.{0,220})$/.exec(text);
      const publisher = /(?:出版社|Publisher)[:：]\s*([^。;；\n]{1,100})/i.exec(text)?.[1];
      function add(name: string, url?: string, title?: string) {
        const ref: Reference = {
          position,
          name,
          url,
          title,
          doi: url?.match(/^https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/[^?#]+)/i)?.[1],
          missing: !url,
          additional: Number(/\+\s*(\d{1,3})$/.exec(name)?.[1] ?? 0),
          verification: "unchecked",
        };
        if (authorYear) {
          ref.author = authorYear[1].trim();
          ref.year = authorYear[2];
          if (!title && authorYear[3]) ref.title = authorYear[3];
        }
        if (publisher) ref.publisher = publisher;
        const key = "ref/" + references.length;
        references.push(ref);
        edge(position, key, "citation");
        if (ref.doi) edge(key, "doi/" + ref.doi, "literature", 95);
        if (previous && insideReference.has(b)) edge(previous, key, "context", 20);
        count++;
      }
      links(b.children, add);
      if (!count && (insideReference.has(b) || (b.type === "paragraph" && sourceLabel(text))))
        add(text);
      if (!insideReference.has(b)) previous = position;
    });
  }
  const chapters = sections(doc);
  for (const chapter of chapters) edge(chapter.parent ?? "document", chapter.id, "section");
  return { metrics, references, chapters, edges, anchors, ...readingEvidence(doc) };
}

export function restoredSession(doc: Conversation) {
  // No original capture exists for local records, even when a plain-text copy survived.
  const index = sourceIndex(doc.source.raw);
  captures.set(index, null);
  attachEvidence(doc, index);
}
export function capturedInput(doc: Conversation) {
  return captures.get(originalEvidence(doc)) ?? null;
}
export async function captureSHA256(doc: Conversation) {
  const raw = capturedInput(doc);
  if (!raw) return null;
  const encoded = new TextEncoder().encode(JSON.stringify([raw.html, raw.text]));
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
