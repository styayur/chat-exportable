import type { DiagnosticsCollector } from "../diagnostics";
import { layout, type Segment, type Tone } from "../layout";
import type { Block } from "../types";
import { inlineToPlainText } from "../ir";

// Convert supported colour evidence to a small theme-aware palette.
// Never copy a CSS declaration or infer success/failure from a number.
function tone(el: Element, fill: boolean): Tone | undefined {
  const style = (el as HTMLElement).style;
  const color = fill ? style?.backgroundColor : style?.color;
  if (color === "var(--color-text-success)") return "green";
  if (color === "var(--color-text-danger)" || color === "var(--color-text-error)") return "red";
  if (color === "var(--color-text-warning)") return "amber";
  const named: Record<string, Tone> = {
    red: "red",
    green: "green",
    blue: "blue",
    orange: "amber",
    gold: "amber",
  };
  if (color && Object.hasOwn(named, color)) return named[color];
  const rgb = color?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (rgb) {
    const [r, g, b] = rgb.slice(1).map(Number);
    if (Math.max(r, g, b) - Math.min(r, g, b) < 35) return "neutral";
    if (r > g && g > b + 40 && g > r * 0.5) return "amber";
    if (r > g && r > b) return "red";
    if (g > r && g > b) return "green";
    if (b > r && b > g) return "blue";
  }
  const classes = el.getAttribute("class") ?? "";
  const t = classes.match(
    fill
      ? /(?:^|\s)bg-(red|rose|green|emerald|blue|amber|orange)-\d+\b/
      : /(?:^|\s)text-(red|rose|green|emerald|blue|amber|orange)-\d+\b/,
  )?.[1];
  return t === "rose"
    ? "red"
    : t === "emerald"
      ? "green"
      : t === "orange"
        ? "amber"
        : (t as Tone | undefined);
}

export function visualBar(el: Element, issues: DiagnosticsCollector) {
  const native = el.matches("progress,meter");
  const aria = el.matches("[role=progressbar],[role=meter]");
  const segments: Segment[] = [];
  const fail = () => {
    issues.warn("visual-partial", "比例或颜色证据不足，保留可用文字 / Incomplete bar evidence");
    return undefined;
  };
  if (native || aria) {
    const read = (k: string, fallback?: number) => {
      const v = el.getAttribute(aria ? "aria-value" + k : k);
      return v === null ? (fallback ?? NaN) : v.trim() ? Number(v) : NaN;
    };
    const min = el.localName === "progress" ? 0 : read("min", 0);
    const max = read("max", aria ? 100 : 1),
      now = read(aria ? "now" : "value");
    if (![min, max, now, max - min].every(Number.isFinite) || min >= max || now < min || now > max)
      return fail();
    segments.push({
      percent: ((now - min) / (max - min)) * 100,
      tone: tone(el, false) ?? "neutral",
    });
  } else {
    if (
      !el.matches("div,section,span,figure") ||
      !el.childElementCount ||
      el.childElementCount > 16
    )
      return;
    const children = Array.from(el.children) as HTMLElement[];
    if (
      !children.every(
        (c) =>
          !c.childNodes.length &&
          c.matches("span,div,i,b") &&
          !c.matches("[hidden],[inert]") &&
          c.style.display !== "none" &&
          c.style.visibility !== "hidden",
      )
    )
      return;
    if (!children.some((c) => c.style.width.endsWith("%") || c.hasAttribute("data-share"))) return;
    if (Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent?.trim())) return;
    for (const c of children) {
      const width = c.getAttribute("data-share") ?? c.style.width;
      const color = tone(c, true);
      if (!/^(?:\d+\.?\d*|\.\d+)%$/.test(width) || !color) return fail();
      const percent = parseFloat(width);
      if (percent > 100) return fail();
      segments.push({ percent, tone: color });
    }
    if (segments.reduce((n, s) => n + s.percent, 0) > 100.000001) return fail();
  }
  issues.info(
    "visual-bar",
    "依据显式数值或可见宽度恢复比例条 / Bar from values or measured widths",
  );
  const label = el.getAttribute("aria-label")?.slice(0, 512);
  return layout("container", [], native || aria ? "progress" : "segments", {
    segments,
    ...(label ? { label } : {}),
  });
}

export function metric(el: Element, blocks: Block[]) {
  if (blocks.length !== 1 || blocks[0].type !== "paragraph") return;
  const s = inlineToPlainText(blocks[0].children).trim();
  if (s.length > 64 || !/^[≈~<>+\-−]?\s*\d[\d,.\s]*[%°µ\p{L}/]{0,12}$/u.test(s)) return;
  const color = tone(el, false);
  if ((!color || color === "neutral") && !el.matches("[data-metric],[data-d-tabular-nums=true]"))
    return;
  return layout("container", blocks, "numeric-label", { tone: color ?? "neutral" });
}
