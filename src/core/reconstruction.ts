import type { DiagnosticsCollector } from "./diagnostics";
import { layout, arrows, validateLayout, type Layout } from "./layout";
import { inlineToPlainText } from "./ir";
import { detectLoss, features, cells, edgePattern, amount, type Finding } from "./perception";
import type { Block, SemanticBlock } from "./types";

export type Authenticity = "EXACT" | "VERIFIED" | "INFERRED" | "STATIC" | "UNRESOLVED";
export interface GraphEdge {
  from: string;
  to: string;
  glyph: string;
  both: boolean;
}
export interface Structure {
  columns: number;
  rows: string[][];
  edges: GraphEdge[];
  parents: number[];
  points: { label: string; value: number; unit: string }[];
}
export interface Candidate {
  algorithm: string;
  shape: Structure;
  metrics: {
    retention: number;
    structure: number;
    visual: number;
    semantic: number;
    constraints: number;
    numeric: number;
    cost: number;
    safe: number;
    render: number;
  };
  score: number;
  confidence: number;
  block: SemanticBlock;
}
export interface Reconstruction {
  version: 1;
  original: string;
  findings: Finding[];
  candidates: Candidate[];
  selected?: Candidate;
  trace: string[];
  truth: { content: Authenticity; layout: Authenticity; behavior: Authenticity };
}
export interface Options {
  columns?: number;
  // Explicitly observed connections between tiers. Never inferred from proximity.
  connectors?: readonly string[];
  threshold?: number;
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  onStep?: (event: StepEvent) => void;
}
const para = (value: string): Block => ({ type: "paragraph", children: [{ type: "text", value }] });
const shape = (rows: string[][], columns = 1): Structure => ({
  rows,
  columns,
  edges: [],
  parents: [],
  points: [],
});
const compact = (s: string) => s.replace(/\s/g, "");
function visible(b: Block): string {
  if (b.type === "paragraph") return inlineToPlainText(b.children);
  if (b.type === "semantic") return b.layout?.arrow ?? b.blocks.map(visible).join("");
  return "";
}
const connector = (arrow: Layout["arrow"]) => layout("connector", [], "observed", { arrow });
function edge(left: string, right: string, glyph: string): GraphEdge {
  const reverse = ["←", "↑"].includes(glyph);
  return {
    from: reverse ? right : left,
    to: reverse ? left : right,
    glyph,
    both: /[↔↕⇄⇅⟷⟺]/.test(glyph),
  };
}
export function tierSpan(lines: string[]) {
  // Evidence of independent groups either side of a short, uniform label run.
  if (lines.length < 8 || lines.length > 30 || lines.some((x) => x.length > 100 || !x.trim()))
    return false;
  const list = (s: string) => s.split(/\s*[·•|]\s*/).length >= 3;
  return (
    list(lines[3]) &&
    list(lines.at(-1)!) &&
    lines.slice(4, -2).every((s) => s.length <= 22 && !/[.!?。！？:：]/.test(s))
  );
}
export function tiers(blocks: Block[], start: number) {
  const lines: string[] = [];
  for (let i = start; i < Math.min(blocks.length, start + 30); i++) {
    const b = blocks[i];
    if (
      b.type !== "paragraph" ||
      b.children.length !== 1 ||
      !["strong", "text"].includes(b.children[0].type)
    )
      break;
    const text = inlineToPlainText(b.children);
    if (text.includes("\n") || text.length > 100) break;
    lines.push(text);
    if (lines.length >= 8 && tierSpan(lines)) return lines;
  }
  return [];
}
type Proposal = {
  shape: Structure;
  body: Block[];
  confidence: number;
  visual: number;
  semantic: number;
  inferred?: boolean;
  observed?: boolean;
};
type Input = ReturnType<typeof features>;
const grid = (rows: string[][], columns: number): Block[] => [
  layout(
    "grid",
    rows.flat().map((s) => layout("card", [para(s)], "cell")),
    "aligned",
    { columns },
  ),
];
function aligned(f: Input): Proposal | undefined {
  const rows = f.lines.map(cells),
    width = rows[0].length;
  if (width < 2 || width > 12 || rows.some((r) => r.length !== width || r.some((c) => !c.trim())))
    return;
  return {
    shape: shape(rows, width),
    body: grid(rows, width),
    confidence: 0.98,
    visual: 1,
    semantic: 1,
  };
}
// Dynamic programming over label/value boundaries. Reject any incomplete cover.
function segments(f: Input): Proposal | undefined {
  const n = f.clean.length,
    dp = new Array<number>(n + 1).fill(Infinity),
    prev = new Array<number>(n + 1).fill(-1);
  dp[0] = 0;
  for (let end = 2; end <= n; end++)
    for (let size = 2; size <= 3 && size <= end; size++) {
      const start = end - size,
        label = f.clean[start];
      if (!/[:：]$/.test(label) && !amount.test(f.clean[end - 1])) continue;
      const cost = dp[start] + (size - 2) * 2 + Number(!/[:：]$/.test(label));
      if (cost < dp[end]) {
        dp[end] = cost;
        prev[end] = start;
      }
    }
  if (prev[n] < 0) return;
  const rows: string[][] = [];
  for (let end = n; end > 0; end = prev[end])
    rows.unshift([f.clean[prev[end]], f.clean.slice(prev[end] + 1, end).join("\n")]);
  if (rows.length < 2) return;
  const s = shape(rows, 2);
  for (const [label, value] of rows) {
    const m = amount.exec(value);
    if (m) s.points.push({ label, value: Number(m[1]), unit: m[2] ?? "" });
  }
  if (
    s.points.length &&
    (s.points.length !== rows.length || new Set(s.points.map((p) => p.unit)).size !== 1)
  )
    return;
  if (s.points.some((p) => /[%％]/.test(p.unit) && (p.value < 0 || p.value > 100))) return;
  return {
    shape: s,
    body: grid(rows, 2),
    confidence: 0.94,
    visual: 0.8,
    semantic: 1,
    inferred: true,
  };
}
function swatches(f: Input): Proposal | undefined {
  const points = f.clean.map((x) => /^■ (.+) (\d{1,3})%$/.exec(x));
  if (points.some((m) => !m || Number(m[2]) > 100)) return;
  const rows = points.map((m) => ["■ " + m![1], m![2] + "%"]);
  const s = shape(rows, 2);
  s.points = points.map((m) => ({ label: m![1], value: Number(m![2]), unit: "%" }));
  return {
    shape: s,
    body: grid(rows, 2),
    confidence: 0.95,
    visual: 0.8,
    semantic: 1,
    inferred: true,
  };
}
function adjacency(f: Input): Proposal | undefined {
  const s = shape(f.clean.map((x) => [x])),
    body: Block[] = [];

  for (const line of f.clean) {
    const parts = line.split(edgePattern);
    if (parts.length === 1 && !s.edges.length) {
      body.push(para(line));
      continue;
    }
    if (parts.length !== 3 || !parts[0] || !parts[2] || parts[0] === parts[2]) return;
    const [a, g, b] = parts;
    s.edges.push(edge(a, b, g));
    const glyph = arrows.find((x) => x === g);
    const node = (x: string) =>
      x.includes(" | ") ? layout("branch", x.split(/( \| )/).map(para), "delimited") : para(x);
    body.push(
      layout("row", [node(a), glyph ? connector(glyph) : para(g), node(b)], "explicit edge"),
    );
  }
  if (s.edges.length < 2) return;
  return { shape: s, body, confidence: 0.98, visual: 0.95, semantic: 1 };
}
function outline(f: Input): Proposal | undefined {
  const s = shape(f.clean.map((x) => [x])),
    body: Block[] = [];
  const stack: { indent: number; index: number; children: Block[] }[] = [
    { indent: -1, index: -1, children: body },
  ];
  for (const [index, line] of f.lines.entries()) {
    const indent = line.length - line.trimStart().length;
    if ((!index && indent) || indent > 16 || indent % 2) return;
    while (stack.at(-1)!.indent >= indent) stack.pop();
    const parent = stack.at(-1)!;
    if (indent > parent.indent + 2) return;
    s.parents.push(parent.index);
    const children: Block[] = [para(line.trim())];
    parent.children.push(layout("group", children, "indent"));
    stack.push({ index, indent, children });
  }
  return { shape: s, body, confidence: 0.95, visual: 1, semantic: 1 };
}
function layered(f: Input, width: number, opts: Options): Proposal | undefined {
  const x = f.clean,
    labels = x.slice(4, -2);
  if (!tierSpan(x) || width < 2 || width > 6 || labels.length % width !== 0) return;
  const rows = [x.slice(0, 2), x.slice(2, 4)];
  for (let i = 0; i < labels.length; i += width) rows.push(labels.slice(i, i + width));
  rows.push(x.slice(-2));
  const s = shape(rows, width);
  const card = (items: string[]) =>
    layout("card", items.map(para), "text group", { align: "center" });
  const groups = [
    card(rows[0]),
    card(rows[1]),
    ...grid(rows.slice(2, -1), width),
    card(rows.at(-1)!),
  ];
  const body: Block[] = [];
  if (opts.connectors && opts.connectors.length !== 3) return;
  for (const [i, g] of groups.entries()) {
    if (i && opts.connectors) {
      const a = arrows.find((x) => x === opts.connectors?.[i - 1]);
      if (!a) return;
      body.push(connector(a));
      s.edges.push(edge(String(i - 1), String(i), a));
    }
    body.push(g);
  }
  return {
    shape: s,
    body,
    confidence: opts.columns === width ? 0.99 : 0.78,
    visual: opts.columns
      ? 1
      : 1 - Math.min(0.6, Math.abs(width / (labels.length / width) - 1.5) / 3),
    semantic: 1,
    inferred: !opts.columns,
    observed: !!opts.connectors,
  };
}
function safeTree(b: Block): boolean {
  if (b.type === "paragraph") return b.children.every((c) => c.type === "text");
  return (
    b.type === "semantic" &&
    !!b.layout &&
    !!validateLayout(b.layout) &&
    !b.geometry &&
    !b.interaction &&
    b.blocks.every(safeTree)
  );
}
export async function* progressive(original: string, options: Options = {}) {
  const first = reconstruct(original, { ...options, limit: 1 });
  yield first;
  if (!first.trace.includes("budget") || options.limit === 1 || options.limit === 0) return;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  yield reconstruct(original, options);
}
export function reconstruct(original: string, opts: Options = {}): Reconstruction {
  const trace: string[] = [],
    candidates: Candidate[] = [];
  const result: Reconstruction = {
    version: 1,
    original,
    findings: [],
    trace,
    candidates,
    truth: { content: "EXACT", layout: "UNRESOLVED", behavior: "STATIC" },
  };
  const deadline = performance.now() + Math.min(250, Math.max(0, opts.timeoutMs ?? 100));
  const stop = () =>
    opts.signal?.aborted ? "cancelled" : performance.now() >= deadline ? "timeout" : "";
  if (stop()) {
    trace.push(stop());
    return result;
  }
  if (original.length > 8192) {
    trace.push("limit");
    return result;
  }
  const f = features(original);
  if (f.lines.length > 96 || f.lines.some((s) => s.length > 512)) {
    result.findings = detectLoss(original);
    trace.push("limit");
    return result;
  }
  const findings = detectLoss(original);
  const tier = tierSpan(f.clean);
  if (tier)
    findings.push({
      type: "LayoutCollapse",
      evidence: "parallel labels between grouped descriptions",
      severity: "warning",
      path: "grid",
      confidence: 0.78,
    });
  result.findings = findings;
  if (!findings.length) {
    trace.push("normal");
    return result;
  }
  const paths = new Set(findings.map((x) => x.path));
  const pool: [string, () => Proposal | undefined][] = [];
  if (tier) {
    for (const width of [2, 3, 4, 5, 6])
      if (opts.columns === undefined || width === opts.columns)
        pool.push(["tiers-" + width, () => layered(f, width, opts)]);
  } else {
    if (paths.has("grid")) pool.push(["aligned", () => aligned(f)]);
    if (paths.has("graph")) pool.push(["adjacency", () => adjacency(f)]);
    if (paths.has("tree")) pool.push(["indent", () => outline(f)]);
    if (paths.has("pairs") || paths.has("series"))
      pool.push(["segmentation", () => segments(f)], ["swatches", () => swatches(f)]);
  }
  // A second lower-cost reading of the same rows, never sufficient for promotion on its own.
  if (pool.length && !tier)
    pool.push([
      "rows",
      () => ({
        shape: shape(f.clean.map((x) => [x])),
        body: f.clean.map(para),
        confidence: 0.55,
        visual: 0.5,
        semantic: 0.6,
        inferred: true,
      }),
    ]);
  const max = Math.max(0, Math.min(8, Math.trunc(opts.limit ?? (f.lines.length > 48 ? 2 : 6))));
  let steps = 0;
  for (const [algorithm, run] of pool) {
    if (stop()) {
      trace.push(stop());
      return result;
    }
    if (steps++ >= max) {
      trace.push("budget");
      break;
    }
    const cost = algorithm === "segmentation" ? f.lines.length * 2 : f.lines.length;
    try {
      opts.onStep?.({ algorithm, stage: "propose", cost });
      if (stop()) {
        trace.push(stop());
        return result;
      }
      const p = run();
      if (!p) {
        trace.push(algorithm + ":constraint");
        continue;
      }
      if (p.shape.rows.some((row) => row.length > 12) || p.shape.rows.flat().length > 192) {
        trace.push(algorithm + ":size");
        continue;
      }
      opts.onStep?.({ algorithm, stage: "validate", cost });
      if (stop()) {
        trace.push(stop());
        return result;
      }
      const block = layout("column", p.body, original, {
        note: p.inferred
          ? "Inferred layout / 推断布局"
          : p.observed
            ? "Manually supplied structure / 人工标注结构"
            : "Reconstructed / 已重建",
      });
      block.rule = "adaptive-" + algorithm + "@1";
      const body = p.observed
        ? p.body.filter((x) => x.type !== "semantic" || !x.layout?.arrow)
        : p.body;
      const retention = Number(compact(body.map(visible).join("")) === compact(original));
      if (!retention) {
        trace.push(algorithm + ":text");
        continue;
      }
      const safe = Number(safeTree(block));
      const numeric = Number(
        p.shape.points.every((point, i) => {
          const v = amount.exec(p.shape.rows[i].at(-1) ?? "");
          return v && Number(v[1]) === point.value && (v[2] ?? "") === point.unit;
        }),
      );
      const constraints = Number(
        p.shape.parents.every((parent, i) => parent < i && parent >= -1) &&
          p.shape.edges.every((e) => e.from !== e.to),
      );
      if (!safe || !numeric || !constraints) {
        trace.push(algorithm + ":rejected");
        continue;
      }
      const metrics = {
        retention,
        structure: algorithm === "rows" ? 0.35 : 1,
        visual: p.visual,
        semantic: p.semantic,
        constraints,
        numeric,
        cost: p.body.length / 96,
        safe,
        render: Math.min(1, 4 / p.shape.columns),
      };
      const score =
        (retention +
          2 * metrics.structure +
          2 * p.visual +
          2 * p.semantic +
          metrics.constraints +
          metrics.numeric +
          metrics.render -
          metrics.cost * 0.1) /
        10;
      candidates.push({
        algorithm,
        shape: p.shape,
        metrics,
        score,
        confidence: p.confidence,
        block,
      });
      trace.push(algorithm + ":valid");
    } catch {
      trace.push(algorithm + ":failed");
    }
  }
  if (stop()) {
    trace.push(stop());
    return result;
  }
  if (trace.some((step) => step.endsWith(":failed"))) return result;
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (best && best.score >= 0.8 && best.confidence >= Math.max(0.75, opts.threshold ?? 0.9)) {
    result.selected = best;
    result.truth.layout =
      best.algorithm.startsWith("tiers") || ["segmentation", "swatches"].includes(best.algorithm)
        ? "INFERRED"
        : "VERIFIED";
  }
  trace.push(result.selected?.algorithm ?? "original");
  return result;
}
// Layout objects survive normalization. Source blocks never travel in the export.
const snapshots = new WeakMap<Layout, Block[]>();
export function rememberRegion(block: SemanticBlock, source: Block[]) {
  if (block.layout) snapshots.set(block.layout, structuredClone(source));
}
export function regionSource(block: Block) {
  if (block.type === "semantic" && block.layout) {
    const source = snapshots.get(block.layout);
    if (source) return structuredClone(source);
  }
}
export function reconstructBlocks(
  blocks: Block[],
  diagnostics: DiagnosticsCollector,
  session = scheduler(),
  message = 0,
) {
  const output: Block[] = [];

  let budget = 250000,
    count = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "paragraph" && b.children.length > 256) {
      diagnostics.info("reconstruction-limit", "Region too long / 段落过长");
      output.push(b);
      continue;
    }
    if (
      b.type !== "paragraph" ||
      !b.children.every((c) => c.type === "text" || c.type === "break" || c.type === "strong")
    ) {
      output.push(b);
      continue;
    }
    const text = inlineToPlainText(b.children);
    budget -= text.length;
    if (budget < 0 || count >= 64) {
      diagnostics.info("reconstruction-limit", "Reconstruction paused / 重建已达上限");
      return output.concat(blocks.slice(i));
    }
    const run = b.children[0]?.type === "strong" ? tiers(blocks, i) : [];
    if (!run.length && b.children.some((c) => c.type === "strong")) {
      output.push(b);
      continue;
    }
    const original = run.length ? run.join("\n") : text;
    if (!/[\n\\[]/.test(original) || original.length > 8192) {
      if (original.length > 8192 && original.includes("\n"))
        diagnostics.info("reconstruction-limit", "Region too long / 段落过长");
      output.push(b);
      continue;
    }
    const r = session.process(original, message, i);
    if (!r) {
      diagnostics.info("reconstruction-limit", "Reconstruction paused / 重建已达上限");
      return output.concat(blocks.slice(i));
    }
    if (session.interrupted) {
      diagnostics.info("reconstruction-limit", "Reconstruction paused / 重建已达上限");
      return output.concat(blocks.slice(i));
    }
    if (r.trace.includes("limit"))
      diagnostics.info("reconstruction-limit", "Region too long / 段落过长");
    if (!r.findings.length) {
      output.push(b);
      continue;
    }
    count++;
    if (r.selected) {
      const chosen = r.selected.block;
      const size = r.selected.shape.rows.flat().length * 4 + 12;
      if (!session.reserve(size)) {
        diagnostics.info("reconstruction-limit", "Reconstruction paused / 重建已达上限");
        return output.concat(blocks.slice(i));
      }

      if (run.length) {
        // Only complete runs of simple text or emphasis can be grouped.
        const source = blocks.slice(i, i + run.length);
        let offset = 0;
        const restore = (node: Block): Block => {
          if (node.type === "paragraph") return source[offset++];
          if (node.type === "semantic") node.blocks = node.blocks.map(restore);
          return node;
        };
        restore(chosen);
        if (offset !== run.length) {
          output.push(b);
          continue;
        }
        i += run.length - 1;
      }
      rememberRegion(chosen, blocks.slice(i + 1 - (run.length || 1), i + 1));
      output.push(chosen);
      diagnostics.info(
        "adaptive-layout",
        "Reconstructed from paragraph evidence / 根据段落证据重建",
        r.selected.algorithm,
      );
    } else {
      output.push(b);
      diagnostics.info(
        "adaptive-unresolved",
        "Original retained / 证据不足，保留原文",
        r.trace.join(", "),
      );
    }
  }
  return output;
}

export type StepEvent = { algorithm: string; stage: "propose" | "validate"; cost: number };
export interface RecoveryLog {
  message: number;
  block: number;
  trace: string[];
  truth: Reconstruction["truth"];
  confidence: number;
  types: string[];
}
const reports = new WeakMap<object, RecoveryLog[]>();
export function recoveryLog(doc: object) {
  return structuredClone(reports.get(doc) ?? []);
}
export function publishLog(doc: object, session: ReturnType<typeof scheduler>) {
  reports.set(doc, session.log);
}
export function scheduler(options: Options = {}) {
  const cache = new Map<string, Reconstruction>();
  const log: RecoveryLog[] = [];
  let remaining = 250000,
    inserted = 0;
  const timeout = Math.max(0, Math.min(250, options.timeoutMs ?? 100));
  let elapsed = 0;
  let interrupted = false;
  function process(original: string, message: number, block: number) {
    const start = performance.now();
    const previous = cache.get(original);
    interrupted ||= !!options.signal?.aborted || elapsed >= timeout;
    if (remaining < original.length || log.length >= 128 || interrupted) {
      const why = options.signal?.aborted ? "cancelled" : elapsed >= timeout ? "timeout" : "budget";
      if (log.length < 129)
        log.push({
          message,
          block,
          trace: [why],
          truth: { content: "EXACT", layout: "UNRESOLVED", behavior: "STATIC" },
          types: [],
          confidence: 0,
        });
      return;
    }
    remaining -= original.length;
    const result = previous
      ? structuredClone(previous)
      : reconstruct(original, { ...options, timeoutMs: timeout - elapsed });
    interrupted ||= result.trace.some(
      (x) => x === "cancelled" || x === "timeout" || x.endsWith(":failed"),
    );
    if (previous) result.trace.push("cache");
    else if (
      cache.size < 24 &&
      result.findings.length &&
      !result.trace.includes("timeout") &&
      !result.trace.includes("cancelled")
    )
      cache.set(original, structuredClone(result));
    elapsed += performance.now() - start;
    if (result.findings.length || result.trace.some((x) => x === "cancelled" || x === "timeout"))
      log.push({
        message,
        block,
        trace: result.trace,
        truth: result.truth,
        types: result.findings.map((x) => x.type),
        confidence: result.selected?.confidence ?? 0,
      });
    return result;
  }
  return {
    process,
    log,
    get interrupted() {
      return interrupted || !!options.signal?.aborted;
    },
    rollback() {
      for (const row of log) {
        row.trace.push("rolled-back");
        row.truth.layout = "UNRESOLVED";
        row.confidence = 0;
      }
    },
    reserve(n: number) {
      inserted += n;
      return inserted <= 1024;
    },
  };
}
