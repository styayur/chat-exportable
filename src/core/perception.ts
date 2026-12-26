import type { Block } from "./types";
import { inlineToPlainText } from "./ir";
import type { DiagnosticsCollector } from "./diagnostics";

export type Loss =
  | "LayoutCollapse"
  | "GridCollapse"
  | "TopologyLoss"
  | "HierarchyLoss"
  | "OrphanLabel"
  | "StyleCollapse"
  | "FormulaFragment"
  | "ChartDegeneration"
  | "InteractiveLoss"
  | "SemanticFragment"
  | "MediaLoss"
  | "OrderingError";
export interface Finding {
  type: Loss;
  evidence: string;
  confidence: number;
  severity: "warning" | "info";
  path: "grid" | "graph" | "tree" | "inspect" | "series" | "pairs";
}
export interface Region {
  message: number;
  block: number;
  original: string;
  findings: Finding[];
}
export const edgePattern = /\s*(↔|↕|⇄|⇅|⟷|⟺|→|←|⇒|↓|↑)\s*/u;
export const amount =
  /^([+-]?(?:\d{1,9}(?:\.\d{1,8})?|\.\d{1,8}))\s*(%|％|[a-zA-Z]{1,6}|[一-龥]{1,3})?$/;
export const cells = (line: string) => line.trim().split(/\t+| {2,}/);
export function features(text: string) {
  const lines = text.split(/\r?\n/),
    clean = lines.map((x) => x.trim());
  const lengths = clean.map((x) => x.length).sort((a, b) => a - b);
  const median = lengths[Math.floor(lines.length / 2)];
  const short = clean.filter((s) => s.length <= 32).length / lines.length;
  const numeric = clean.filter((s) => amount.test(s)).length / lines.length;
  const edges = clean.filter((s) => edgePattern.test(s)).length;
  const widths = lines.map((line) => cells(line).length);
  return { text, lines, clean, median, short, numeric, edges, widths };
}
export type Detector = (
  f: ReturnType<typeof features>,
  emit: (type: Loss, evidence: string, path: Finding["path"], confidence: number) => void,
) => void;
export const detectors: Readonly<Record<string, Detector>> = {
  repeated({ clean, short, widths }, emit) {
    if (clean.length < 3 || short < 0.65) return;
    if (widths.every((n) => n >= 2 && n <= 12)) {
      emit(
        "GridCollapse",
        "repeated column breaks",
        "grid",
        widths.every((n) => n === widths[0]) ? 0.98 : 0.81,
      );
      emit("LayoutCollapse", "aligned rows", "grid", 0.93);
    }
    if (
      clean.length % 2 === 0 &&
      clean.length >= 4 &&
      clean.every((s, i) => (i % 2 ? amount.test(s) : /\p{L}/u.test(s) && !amount.test(s)))
    ) {
      emit("OrphanLabel", "alternating short labels", "series", 0.95);
      emit("ChartDegeneration", "label / quantity cycles", "series", 0.95);
    }
    if (
      clean.length % 2 === 0 &&
      clean.every((s, i) => (i % 2 ? !/[:：]$/.test(s) : /[:：]$/.test(s)))
    )
      emit("SemanticFragment", "repeated label / value split", "pairs", 0.94);
  },
  structure({ lines, clean, edges, short }, emit) {
    if (edges >= 2 && short >= 0.6)
      emit("TopologyLoss", "multiple explicit connectors", "graph", 0.98);
    if (
      lines.length >= 3 &&
      lines.filter((x) => /^ {2,}\S/.test(x)).length >= 2 &&
      lines.some((x) => /^ {4,}\S/.test(x)) &&
      short > 0.8
    )
      emit("HierarchyLoss", "nested indentation", "tree", 0.95);
    if (
      clean.length >= 3 &&
      clean.every((x) => /^\d{1,4} *\|/.test(x)) &&
      clean.some((x, i) => i > 0 && Number.parseInt(x) < Number.parseInt(clean[i - 1]))
    )
      emit("OrderingError", "descending ordinal", "inspect", 0.96);
    if (clean.length >= 2 && clean.every((s) => /^■ .+ \d{1,3}%$/.test(s)))
      emit("StyleCollapse", "uniform swatches with percentages", "series", 0.96);
  },
  explicit({ text, clean }, emit) {
    if (
      /\\(?:d?frac|sqrt|begin|sum|int)\b/.test(text) &&
      text.split("{").length !== text.split("}").length
    )
      emit("FormulaFragment", "unbalanced TeX group", "inspect", 0.97);
    if (
      clean.some((s) =>
        /^\[(?:image unavailable|attachment missing|图片缺失|media unavailable|附件缺失)\]$/i.test(
          s,
        ),
      )
    )
      emit("MediaLoss", "media tombstone", "inspect", 0.99);
    if (/\[\s*-?\d{1,8}\s*\.\.\s*-?\d{1,8}\s*\]/.test(text) && clean.some((x) => /=\s*\?$/.test(x)))
      emit("InteractiveLoss", "bounds without output", "inspect", 0.97);
  },
};
export function detectLoss(text: string, registry = detectors): Finding[] {
  if (
    !text ||
    text.length > 8192 ||
    !/[\n\\[]/.test(text) ||
    (/^(?:\s*(?:[-*+]\s|\d+[.)]\s|~~~|\x60{3}|\||# |>|[$]{2}))|[{};]\s*$/m.test(text) &&
      !/\\(?:d?frac|sqrt|begin|sum|int)\b/.test(text))
  )
    return [];
  const lines = text.split("\n");
  if (lines.some((s) => s.length > 512 || !s.trim())) return [];
  if (lines.length > 96) {
    // Only inspect explicit tab stops in a bounded rectangle. Never build this grid.
    if (registry !== detectors || lines.length > 512) return [];
    const width=lines[0].split("\t").length;
    if (width < 2 || width > 12 || !lines.every(s=>{
      const row=s.split("\t");
      return row.length===width && row.every(c=>!!c.trim());
    })) return [];
    return [{type:"GridCollapse",evidence:"Repeated tab stops beyond layout limit / 超出布局上限的连续制表符",path:"inspect",confidence:0.9,severity:"warning"}];
  }
  const f = features(text);
  const findings: Finding[] = [];
  for (const run of Object.values(registry))
    run(f, (type, evidence, path, confidence) =>
      findings.push({
        type,
        evidence,
        path,
        confidence,
        severity: path === "inspect" ? "warning" : "info",
      }),
    );
  return findings;
}
export function perceive(
  messages: readonly { blocks: Block[] }[],
  diagnostics?: DiagnosticsCollector,
): Region[] {
  const found: Region[] = [];
  let remaining = 250000;
  for (const [message, m] of messages.entries())
    for (const [block, b] of m.blocks.entries()) {
      if (
        b.type !== "paragraph" ||
        b.children.length > 1024 ||
        !b.children.every((c) => c.type === "break" || c.type === "text")
      )
        continue;
      const original = inlineToPlainText(b.children);
      remaining -= original.length;
      if (remaining < 0 || found.length >= 128) {
        diagnostics?.info("perception-limit", "Analysis budget reached / 已达分析上限");
        return found;
      }
      const findings = detectLoss(original);
      if (findings.length) {
        found.push({ message, block, original, findings });
        for (const f of findings)
          diagnostics?.info(
            "loss-" + f.type,
            f.evidence,
            [message + 1, block + 1, f.confidence, f.path].join(" / "),
          );
      }
    }
  return found;
}
