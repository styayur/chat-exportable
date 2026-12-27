import type { Block, SemanticBlock, Conversation } from "./types";
import { safePaint } from "./geometry";
import { group } from "./recovery";
import { inlineToPlainText } from "./ir";
import { nodeEntries } from "./identity";
import { InputLimitError } from "./limits";
import type { DiagnosticsCollector } from "./diagnostics";

export const spaces = [
  "container",
  "card",
  "row",
  "column",
  "grid",
  "group",
  "flow",
  "connector",
  "branch",
  "timeline",
  "stack",
  "divider",
  "metricGroup",
] as const;
export const arrows = ["↑", "→", "↓", "←", "↔", "↕", "⇢", "⇣", "⇒", "⇓"] as const;
export const tones = ["green", "red", "blue", "amber", "neutral"] as const;
export type Tone = (typeof tones)[number];
export interface Segment {
  percent: number;
  tone: Tone;
}
export interface Layout {
  swatch?: string;
  segments?: Segment[];
  tone?: Tone;
  spread?: boolean;
  version: 1;
  kind: (typeof spaces)[number];
  axis: "row" | "column";
  align: "start" | "center" | "end" | "stretch";
  columns: number;
  span: number;
  emphasis: boolean;
  arrow?: (typeof arrows)[number];
  label?: string;
  note?: string;
}
export function validateLayout(value: unknown) {
  const l = value as Layout;
  if (
    !l ||
    l.version !== 1 ||
    (l.swatch !== undefined && (typeof l.swatch !== "string" || !safePaint(l.swatch))) ||
    !spaces.includes(l.kind) ||
    (l.tone !== undefined && !tones.includes(l.tone)) ||
    (l.spread !== undefined && typeof l.spread !== "boolean") ||
    (l.segments !== undefined &&
      (l.kind !== "container" ||
        !Array.isArray(l.segments) ||
        l.segments.length < 1 ||
        l.segments.length > 16 ||
        l.segments.some(
          (s) =>
            !s ||
            !Number.isFinite(s.percent) ||
            s.percent < 0 ||
            s.percent > 100 ||
            !tones.includes(s.tone) ||
            Object.keys(s).some((k) => k !== "percent" && k !== "tone"),
        ) ||
        l.segments.reduce((n, s) => n + s.percent, 0) > 100.000001)) ||
    !["row", "column"].includes(l.axis) ||
    !["start", "center", "end", "stretch"].includes(l.align) ||
    typeof l.emphasis !== "boolean" ||
    ![l.columns, l.span].every((v) => Number.isInteger(v) && v >= 1 && v <= 12) ||
    [l.label, l.note].some((s) => s !== undefined && (typeof s !== "string" || s.length > 512)) ||
    (l.kind === "connector" ? !l.arrow || !arrows.includes(l.arrow) : l.arrow !== undefined) ||
    Object.keys(l).some(
      (k) =>
        ![
          "version",
          "kind",
          "axis",
          "align",
          "span",
          "columns",
          "emphasis",
          "label",
          "note",
          "arrow",
          "segments",
          "swatch",
          "tone",
          "spread",
        ].includes(k),
    )
  )
    throw new InputLimitError("layout-invalid", "Invalid layout / 布局声明无效");
  return l;
}
export function layout(
  kind: Layout["kind"],
  blocks: Block[],
  source: string,
  props: Partial<Layout> = {},
): SemanticBlock {
  return {
    ...group("layout", blocks, "spatial", source),
    layout: validateLayout({
      version: 1,
      kind,
      axis: kind === "row" || kind === "branch" ? "row" : "column",
      align: "stretch",
      span: 1,
      columns: 1,
      emphasis: false,
      ...props,
    }),
  };
}
function asArrow(b: Block) {
  if (b.type !== "paragraph" || b.children.some((c) => c.type !== "text" && c.type !== "strong"))
    return;
  const s = inlineToPlainText(b.children).trim();
  return arrows.find((a) => s === a);
}
export function recoverSpace(
  el: Element | null,
  blocks: Block[],
  issues: DiagnosticsCollector,
): Block[] {
  if (!blocks.length) return blocks;
  const style = (el as HTMLElement | null)?.style;
  const cls = el?.classList;
  const component = el?.getAttribute("data-d-component");
  const directionHint = el?.getAttribute("data-d-direction");
  const box = component === "box";
  const bordered =
    box &&
    el?.hasAttribute("data-d-has-border") &&
    el.getAttribute("data-d-has-border") !== "false";
  const hint =
    el?.getAttribute("data-layout") ??
    (box
      ? directionHint === "row"
        ? "row"
        : bordered
          ? "card"
          : directionHint === "col" || directionHint === "column"
            ? "column"
            : "container"
      : component === "grid-item"
        ? "container"
        : component === "card" ||
            component === "grid" ||
            component === "row" ||
            component === "column" ||
            component === "stack" ||
            component === "group"
          ? component
          : null);
  const axis =
    style?.flexDirection.startsWith("column") || cls?.contains("flex-col") ? "column" : "row";
  let kind = spaces.find((k) => k === hint && k !== "connector");
  const direction = blocks.map(asArrow);
  const flow = direction.some(Boolean) && blocks.length > 1;
  const grid = !!style?.gridTemplateColumns || style?.display === "grid" || cls?.contains("grid");
  const flex = style?.display === "flex" || cls?.contains("flex");
  const border =
    (style?.border && !/^0|none/.test(style.border)) ||
    (style?.borderLeft && !/^0|none/.test(style.borderLeft)) ||
    cls?.contains("border");
  const card =
    bordered ||
    cls?.contains("card") ||
    el?.hasAttribute("data-card") ||
    border ||
    (style?.borderRadius && (style.backgroundColor || style.padding)) ||
    Array.from(cls ?? []).some((c) => /^rounded(?:-\w+)?$/.test(c));
  const spread =
    el?.getAttribute("data-d-justify") === "between" ||
    !!el?.querySelector(":scope > [data-d-component=spacer]") ||
    style?.justifyContent === "space-between" ||
    cls?.contains("justify-between") ||
    el?.hasAttribute("data-spread");
  const label = el?.getAttribute("aria-label")?.slice(0, 512);
  if (flow && (kind === "row" || kind === "column")) kind = "flow";
  if (!kind) {
    if (flow) kind = "flow";
    else if (grid) kind = "grid";
    else if (flex && blocks.length >= 2) kind = axis;
    else if (card) kind = "card";
    else if (
      blocks.length > 1 &&
      el?.matches("div,section,article") &&
      el.parentElement?.matches('[data-layout],.grid,.flex,[style*="grid"],[style*="flex"]')
    )
      kind = "container";
    else if (el?.getAttribute("role") === "group") kind = "group";
    else return blocks;
  }
  const children = blocks.map((b, i) => {
    const arrow = direction[i];
    if (arrow) {
      if (!i || !blocks[i + 1] || direction[i - 1] || direction[i + 1])
        issues.warn("connector-unknown", "连接端点未知 / Unknown connector endpoint");
      return layout("connector", [], "glyph", { arrow });
    }
    if (b.type === "thematicBreak") return layout("divider", [], "hr");
    return b;
  });
  const tracks = style?.gridTemplateColumns?.trim() ?? "";
  const cols = Number(
    tracks.match(/^repeat\(\s*(\d+)/)?.[1] ??
      el?.className?.toString().match(/\bgrid-cols-(\d+)/)?.[1] ??
      (tracks ? tracks.split(/\s+/).length : Math.min(3, blocks.length)),
  );
  const span = Number(style?.gridColumn?.match(/span\s+(\d+)/)?.[1] ?? 1);
  const align = el?.getAttribute("data-d-align") ?? style?.alignItems?.replace(/^flex-/, "");
  const horiz = direction.some((a) => a && "→←↔⇢⇒".includes(a));
  const node = layout(
    kind,
    children,
    hint
      ? el?.hasAttribute("data-layout")
        ? "data-layout"
        : "component-" + component
      : flow
        ? "glyph"
        : (el?.localName ?? "text"),
    {
      axis:
        kind === "flow"
          ? horiz
            ? "row"
            : "column"
          : kind === "row" || kind === "branch" || kind === "grid"
            ? "row"
            : "column",
      align: align === "center" || align === "end" || align === "start" ? align : "stretch",
      columns: Math.min(12, Math.max(1, cols)),
      span: Math.min(12, Math.max(1, span)),
      ...(spread && kind === "row" ? { spread: true } : {}),
      emphasis: !!(style?.borderLeft || style?.backgroundColor || cls?.contains("accent")),
      ...(label ? { label } : {}),
    },
  );
  if (hint && !flow && (kind !== "grid" || tracks || cls?.value.match(/grid-cols-\d+/))) {
    node.level = "exact";
    node.rule = "explicit-container@1";
  }
  if (kind === "flow" && !flow)
    issues.warn("connector-unknown", "未提供连接方向 / No explicit direction");
  issues.info("layout-recovered", "根据容器或箭头恢复布局 / Layout from containers or arrows");
  if (card && ["grid", "row", "column", "metricGroup"].includes(kind))
    return [layout("card", [node], "border")];
  return [node];
}

export function plainFlows(blocks: Block[], issues: DiagnosticsCollector) {
  const next: Block[] = [];
  for (const b of blocks) {
    if (
      b.type === "paragraph" &&
      b.children.every((c) => c.type === "text" || c.type === "break")
    ) {
      const lines = inlineToPlainText(b.children).split("\n");
      if (lines.length > 2 && lines.some((s) => arrows.some((a) => a === s.trim()))) {
        next.push(
          ...recoverSpace(
            null,
            lines
              .filter((s) => s.trim())
              .map((value) => ({ type: "paragraph", children: [{ type: "text", value }] })),
            issues,
          ),
        );
        continue;
      }
    }
    next.push(b);
  }
  return recoverSpace(null, next, issues);
}

// A connector occupies a slot. Resolve its endpoints in this revision only.
// Never retain references into a previous tree or a copied subgraph.
export function connections(doc: Conversation) {
  const entries = nodeEntries(doc);
  const ids = new Map(
    entries.filter((e) => !["interaction", "geometry"].includes(e.kind)).map((e) => [e.node, e.id]),
  );
  return entries.flatMap((e) => {
    const n = e.node;
    if (!("type" in n) || n.type !== "semantic" || !n.layout?.arrow) return [];
    const p = e.parent?.node;
    const siblings = p && "blocks" in p ? p.blocks : [];
    const i = siblings.indexOf(n);
    const endpoint = (b?: Block) =>
      b && !(b.type === "semantic" && b.layout && ["connector", "divider"].includes(b.layout.kind))
        ? (ids.get(b) ?? null)
        : null;
    const pair = [endpoint(siblings[i - 1]), endpoint(siblings[i + 1])];
    if (["↑", "←"].includes(n.layout.arrow)) pair.reverse();
    return [{ id: e.id, from: pair[0], to: pair[1], arrow: n.layout.arrow }];
  });
}
