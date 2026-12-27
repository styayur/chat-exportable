import { metric, visualBar } from "./visual";
import { citationEvidence } from "../evidence";
import { layout, recoverSpace } from "../layout";
import { recoverControls } from "../interaction/controls";
import { validateModel } from "../interaction/runtime";
import type { DiagnosticsCollector } from "../diagnostics";
import { group, chartRows } from "../recovery";
import { safePaint, readGeometry } from "../geometry";
import { InputLimitError, LIMITS } from "../limits";
import {
  sanitizedInputDocument,
  hadUnsafeInput,
  removedTarget,
  rejectedDiagram,
  classifyAttachment,
  classifyImageSrc,
  normalizeLang,
  normalizeWhitespace,
  sanitizeHref,
  stripControlChars,
  stripZeroWidth,
} from "../sanitize";
import type {
  Align,
  Block,
  HeadingBlock,
  Inline,
  ListBlock,
  ListItem,
  ParagraphBlock,
  TableBlock,
  TableCell,
  TableRow,
} from "../types";

export interface HtmlConvertState {
  diagnostics: DiagnosticsCollector;
  doc: Document;
  tableCells: number;
  svgWarned: boolean;
  mediaWarned: boolean;
  numeric?: number;
  consumed: Set<Element>;
}

export function createHtmlState(
  diagnostics: DiagnosticsCollector,
  doc: Document,
): HtmlConvertState {
  if (hadUnsafeInput(doc))
    diagnostics.warn("unsafe-html-removed", "已移除粘贴内容中的不安全或不可执行元素。");
  return {
    diagnostics,
    doc,
    tableCells: 0,
    svgWarned: false,
    mediaWarned: false,
    consumed: new Set(),
  };
}

export function parseHtmlDocument(html: string): Document {
  const doc = sanitizedInputDocument(html);
  const stack: [Element, number][] = [[doc.documentElement, 0]];
  while (stack.length) {
    const pair = stack.pop();
    if (!pair) break;
    const [el, depth] = pair;
    if (depth > LIMITS.maxDomDepth)
      throw new InputLimitError("nesting-limit", "HTML nesting limit");
    for (let child = el.firstElementChild; child; child = child.nextElementSibling)
      stack.push([child, depth + 1]);
  }
  return doc;
}

const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "iframe",
  "object",
  "embed",
  "applet",
  "frame",
  "frameset",
  "link",
  "meta",
  "base",
  "title",
  "head",
  "button",
  "select",
  "option",
  "optgroup",
  "textarea",
  "input",
  "canvas",
  "audio",
  "video",
  "source",
  "track",
  "map",
  "area",
]);

const DANGEROUS_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "applet",
  "frame",
  "frameset",
  "template",
  "noscript",
]);

const CONTAINER_TAGS = new Set([
  "address",
  "article",
  "aside",
  "center",
  "details",
  "dialog",
  "dir",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "header",
  "hgroup",
  "main",
  "menu",
  "nav",
  "p",
  "section",
]);

// Accept only repeated, plain, individually labelled swatches next to a drawing.
// Unknown children fall through the normal adapter intact.
function legend(el: Element,state:HtmlConvertState) {
  if (!el.matches("div,ul,section,header") || el.childElementCount<2 || el.childElementCount>16 ||
      !el.parentElement?.querySelector(":scope > svg") ||
      Array.from(el.childNodes).some(n=>n.nodeType===3 && n.textContent?.trim())) return;
  const entries: Block[]=[];
  for (const item of el.children){
    if(hasHiddenMarker(item)||item.querySelector("a,img,button,input,code,math")||
       Array.from(item.querySelectorAll("*")).some(n=>!n.matches("span,i,b,div,small,strong"))) return;
    const markers=Array.from(item.querySelectorAll<HTMLElement>("i,span,b,div")).filter(n=>!n.childNodes.length&&n.style.backgroundColor);
    if(markers.length!==1)return;
    const marker=markers[0];
    const color=marker.getAttribute("style")?.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i)?.[1].trim();
    const name=deepText(item);
    if(!color||!safePaint(color)||!name||name.length>128)return;
    entries.push(layout("container",[makeParagraph([{type:"text",value:name}])],"series-label",{swatch:color}));
  }
  state.diagnostics.info("legend-recovered","保留可见色标和系列名称 / Paired legend labels");
  return group("figure",entries,"legend","swatches",undefined,true);
}

function tagOf(el: Element): string {
  return el.localName.toLowerCase();
}

export function hasHiddenMarker(el: Element): boolean {
  if (
    (el.hasAttribute("data-ce-generated") ||
      /\bce-(?:loss|space-note|render-note|attachment-note)\b/.test(
        el.getAttribute("class") ?? "",
      )) &&
    el.closest(".ce-export-doc")
  )
    return true;
  if (el.hasAttribute("inert")) return true;
  if (el.hasAttribute("hidden")) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  const cls = el.getAttribute("class") ?? "";
  if (/(?:^|\s)(?:sf-hidden|sr-only|visually-hidden|screen-reader-text|u-hidden)(?:\s|$)/i.test(cls)) {
    return true;
  }
  const style = (el as HTMLElement).style;
  if (style && (style.display === "none" || style.visibility === "hidden")) return true;
  return false;
}

function shouldSkipElement(el: Element, state: HtmlConvertState): boolean {
  const tag = tagOf(el);
  if (tag === "svg") {
    if (!state.svgWarned) {
      state.diagnostics.warn(
        "svg-ignored",
        "已忽略粘贴内容中的原始 SVG 图形；图表请使用 Mermaid 代码块。",
      );
      state.svgWarned = true;
    }
    return true;
  }
  if (DANGEROUS_TAGS.has(tag)) {
    state.diagnostics.warn(
      "unsafe-html-removed",
      "已移除粘贴内容中的不安全或不可执行元素。",
      `<${tag}>`,
    );
    return true;
  }
  if (tag === "canvas" || tag === "audio" || tag === "video") {
    if (!state.mediaWarned) {
      state.diagnostics.warn("media-ignored", "不支持直接渲染嵌入的音视频或画布内容，已忽略。");
      state.mediaWarned = true;
    }
    return true;
  }
  if (state.consumed.has(el) || SKIP_TAGS.has(tag)) return true;
  if (hasHiddenMarker(el)) return true;
  return false;
}

function makeParagraph(children: Inline[]): ParagraphBlock {
  return { type: "paragraph", children };
}

function textInline(value: string): Inline | null {
  const cleaned = stripControlChars(stripZeroWidth(value));
  const normalized = normalizeWhitespace(cleaned);
  if (!normalized) return null;
  return { type: "text", value: normalized };
}

function pushText(buffer: Inline[], raw: string): void {
  const node = textInline(raw);
  if (!node) return;
  buffer.push(node);
}

function normalizeInlineCode(value: string): string {
  return stripControlChars(stripZeroWidth(value)).replace(/\s+/g, " ").trim();
}

function visibleText(el: Element): string {
  let value = "";
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) value += n.nodeValue;
    else if (
      n.nodeType === Node.ELEMENT_NODE &&
      !hasHiddenMarker(n as Element) &&
      !SKIP_TAGS.has(tagOf(n as Element))
    )
      value += visibleText(n as Element);
  }
  return value;
}
function deepText(el: Element): string {
  return normalizeWhitespace(stripZeroWidth(visibleText(el))).trim();
}

interface MathExtraction {
  tex: string;
  display: boolean;
}

function katexDisplay(el: Element): boolean {
  if (el.classList.contains("katex-display")) return true;
  const parent = el.parentElement;
  if (parent && parent.classList.contains("katex-display")) return true;
  return false;
}

function extractMath(el: Element, state: HtmlConvertState): MathExtraction | null {
  const tag = tagOf(el);
  const isKatex = el.classList.contains("katex") || el.classList.contains("katex-display");
  const isMath = tag === "math";
  const isMjx = tag === "mjx-container";
  if (!isKatex && !isMath && !isMjx) return null;

  let annotation: Element | null = null;
  if (isKatex) {
    annotation = el.querySelector('annotation[encoding="application/x-tex"]');
    if (!annotation && el.classList.contains("katex")) {
      annotation = el.querySelector(".katex-mathml annotation");
    }
  } else if (isMath) {
    annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  } else {
    annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  }

  let display = false;
  if (isKatex) {
    display = katexDisplay(el);
  } else if (isMath) {
    display = el.getAttribute("display") === "block";
    const parent = el.parentElement;
    if (
      parent &&
      (parent.classList.contains("katex-display") || tagOf(parent) === "mjx-container")
    ) {
      display = display || parent.classList.contains("katex-display");
    }
  } else {
    display = el.getAttribute("display") === "true" || el.hasAttribute("display");
    const parent = el.parentElement;
    if (parent && parent.classList.contains("katex-display")) display = true;
  }

  if (annotation) {
    const tex = (annotation.textContent ?? "").replace(/\r\n?/g, "\n").trim();
    if (tex) return { tex, display };
  }

  state.diagnostics.warn(
    "math-annotation-missing",
    "公式缺少可提取的 LaTeX 源码，已按可见文本保留，未推断或重写公式。",
    isKatex
      ? "KaTeX without annotation"
      : isMjx
        ? "MathJax without annotation"
        : "MathML without annotation",
  );
  return null;
}

function inlineFromChildren(parent: Node, state: HtmlConvertState, depth: number): Inline[] {
  const out: Inline[] = [];
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      pushText(out, (child as Text).data);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      out.push(...inlineFromElement(child as Element, state, depth + 1));
    }
  }
  return out;
}

function inlineFromElement(el: Element, state: HtmlConvertState, depth: number): Inline[] {
  if (hasHiddenMarker(el) || state.consumed.has(el)) return [];
  if (depth > LIMITS.maxNestingDepth) {
    const text = deepText(el);
    return text ? [{ type: "text", value: text }] : [];
  }
  const tag = tagOf(el);

  const math = extractMath(el, state);
  if (math) return [{ type: "math", tex: math.tex }];

  if (tag === "math" || tag === "mjx-container") {
    const fallback = deepText(el);
    return fallback ? [{ type: "text", value: fallback }] : [];
  }

  if (shouldSkipElement(el, state)) return [];

  if (tag === "br") return [{ type: "break" }];

  if (tag === "code") {
    const value = normalizeInlineCode(visibleText(el));
    return value ? [{ type: "inlineCode", value }] : [];
  }

  if (el.matches("[data-d-component=favicon]") && el.closest("[data-d-component=badge]")) return [];
  if (tag === "img") {
    return imageFromElement(el, state);
  }

  if (tag === "picture") {
    const img = el.querySelector("img");
    return img ? imageFromElement(img, state) : inlineFromChildren(el, state, depth);
  }

  const children =
    tag === "a" ? linkFromElement(el, state, depth) : inlineFromChildren(el, state, depth);
  if (
    isSource(el) &&
    !el.parentElement?.closest("cite,[data-citation],.ce-export-doc .ce-reference")
  ) {
    if (
      citationEvidence({ rule: "inline-source@1", blocks: [makeParagraph(children)] }, "")
        .missingCount
    )
      state.diagnostics.warn("reference-partial", "Incomplete source links");
    return children.length ? [{ type: "emphasis", citation: true, children }] : [];
  }
  if (tag === "a") return children;

  switch (tag) {
    case "strong":
    case "b":
      return children.length ? [{ type: "strong", children }] : [];
    case "em":
    case "i":
      return children.length ? [{ type: "emphasis", children }] : [];
    case "del":
    case "s":
    case "strike":
      return children.length ? [{ type: "delete", children }] : [];
    case "sub":
      return children.length ? [{ type: "sub", children }] : [];
    case "sup":
      return children.length ? [{ type: "sup", children }] : [];
    case "mark":
      return children.length ? [{ type: "mark", children }] : [];
    case "kbd":
      return children.length ? [{ type: "kbd", children }] : [];
    default:
      return children;
  }
}

function imageFromElement(el: Element, state: HtmlConvertState): Inline[] {
  const rawSrc = el.getAttribute("src") ?? removedTarget(el) ?? "";
  const alt = normalizeWhitespace(el.getAttribute("alt") ?? "").trim();
  const title = normalizeWhitespace(el.getAttribute("title") ?? "").trim();
  return imageFromParts(rawSrc, alt, title, state.diagnostics);
}

export function imageFromParts(
  rawSrc: string,
  altInput: string,
  titleInput: string,
  diagnostics: DiagnosticsCollector,
): Inline[] {
  const alt = normalizeWhitespace(altInput).trim();
  const title = normalizeWhitespace(titleInput).trim();
  if (!rawSrc.trim()) return alt ? [{ type: "text", value: alt }] : [];
  const { kind, src } = classifyImageSrc(rawSrc);
  if (kind === "blocked") {
    diagnostics.warn(
      "image-blocked",
      "图片地址不受支持或超过大小限制，已替换为占位符（不加载、不嵌入）。",
      rawSrc.startsWith("data:") ? "data: image blocked" : rawSrc.slice(0, 80),
    );
  }
  return [
    {
      type: "image",
      src,
      alt,
      ...(title ? { title } : {}),
      kind,
    },
  ];
}

function isAttachmentAnchor(el: Element): boolean {
  if (el.hasAttribute("download")) return true;
  const href = (el.getAttribute("href") ?? "").trim();
  if (/^(?:sandbox|file):/i.test(href)) return true;
  const cls = el.getAttribute("class") ?? "";
  return /(?:^|\s)(?:attachment|file-attachment)(?:\s|$)/i.test(cls);
}

function linkFromElement(el: Element, state: HtmlConvertState, depth: number): Inline[] {
  const rawHref = (el.getAttribute("href") ?? removedTarget(el) ?? "").trim();
  const children = inlineFromChildren(el, state, depth);
  const label = children.length ? "" : el.getAttribute("aria-label") || deepText(el);
  if (!children.length && label) children.push({ type: "text", value: label });
  if (
    children.length === 1 &&
    children[0].type === "image" &&
    el.hasAttribute("aria-label") &&
    !children[0].alt
  )
    children.push({ type: "text", value: el.getAttribute("aria-label") ?? "" });
  const forceAttachment = isAttachmentAnchor(el);
  const download = normalizeWhitespace(el.getAttribute("download") ?? "").trim();
  const title = normalizeWhitespace(el.getAttribute("title") ?? "").trim();
  return linkFromParts(rawHref, title, children, state.diagnostics, {
    forceAttachment,
    nameHint: download || label,
  });
}

export function linkFromParts(
  rawHrefInput: string,
  titleInput: string,
  children: Inline[],
  diagnostics: DiagnosticsCollector,
  options: { forceAttachment?: boolean; nameHint?: string } = {},
): Inline[] {
  const rawHref = rawHrefInput.trim();
  const label = inlinePlain(children);
  const title = normalizeWhitespace(titleInput).trim();
  if (!rawHref) return children.length ? children : label ? [{ type: "text", value: label }] : [];

  if (options.forceAttachment) {
    const attachment = classifyAttachment(rawHref, options.nameHint || label);
    if (attachment.isAttachment) {
      if (!attachment.available) {
        diagnostics.warn(
          "attachment-link-unavailable",
          "附件链接指向原平台的沙箱地址，离开原平台后无法解析；已保留附件名称，未虚构内容。",
          attachment.name,
        );
      }
      return [
        {
          type: "attachment",
          name: attachment.name || "attachment",
          ...(attachment.available && attachment.href ? { href: attachment.href } : {}),
          available: attachment.available,
        },
      ];
    }
  }

  const attachment = classifyAttachment(rawHref, options.nameHint || label);
  if (attachment.isAttachment) {
    if (!attachment.available) {
      diagnostics.warn(
        "attachment-link-unavailable",
        "附件链接指向原平台的沙箱地址，离开原平台后无法解析；已保留附件名称，未虚构内容。",
        attachment.name,
      );
    }
    return [
      {
        type: "attachment",
        name: attachment.name || "attachment",
        ...(attachment.available && attachment.href ? { href: attachment.href } : {}),
        available: attachment.available,
      },
    ];
  }

  const href = sanitizeHref(rawHref);
  if (!href) {
    diagnostics.warn(
      "link-blocked",
      "已移除不安全的链接协议，只保留链接文字。",
      rawHref.slice(0, 80),
    );
    return children.length ? children : label ? [{ type: "text", value: label }] : [];
  }
  const linkChildren = children.length ? children : [{ type: "text" as const, value: rawHref }];
  return [
    {
      type: "link",
      href,
      ...(title ? { title } : {}),
      children: linkChildren,
    },
  ];
}

function inlinePlain(inlines: readonly Inline[]): string {
  let out = "";
  for (const node of inlines) {
    if (node.type === "text" || node.type === "inlineCode") out += node.value;
    else if (node.type === "math") out += node.tex;
    else if (node.type === "image") out += node.alt;
    else if (node.type === "attachment") out += node.name;
    else if (node.type === "break") out += " ";
    else if ("children" in node) out += inlinePlain(node.children);
  }
  return out.trim();
}

function mergeAndTrimInlines(inlines: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const node of inlines) {
    if (node.type === "text") {
      if (!node.value) continue;
      const prev = merged[merged.length - 1];
      if (prev && prev.type === "text") {
        prev.value = normalizeWhitespace(prev.value + node.value);
      } else {
        const value = normalizeWhitespace(node.value);
        if (value) merged.push({ type: "text", value });
      }
    } else {
      merged.push(node);
    }
  }
  while (merged.length && merged[0].type === "break") merged.shift();
  while (merged.length && merged[merged.length - 1].type === "break") merged.pop();
  const first = merged[0];
  if (first && first.type === "text") {
    first.value = first.value.replace(/^\s+/, "");
    if (!first.value) merged.shift();
  }
  const last = merged[merged.length - 1];
  if (last && last.type === "text") {
    last.value = last.value.replace(/\s+$/, "");
    if (!last.value) merged.pop();
  }
  // Trim whitespace around hard breaks for cleaner reading.
  return merged;
}

function splitParagraphs(inlines: Inline[]): Inline[][] {
  const cleaned: Inline[] = [];
  for (let i = 0; i < inlines.length; i += 1) {
    const node = inlines[i];
    if (node.type === "text" && /^\s+$/.test(node.value)) {
      const prev = cleaned[cleaned.length - 1];
      const next = inlines[i + 1];
      if (prev?.type === "break" && next?.type === "break") continue;
      if (prev?.type === "break" || next?.type === "break") continue;
    }
    cleaned.push(node);
  }
  const paragraphs: Inline[][] = [];
  let current: Inline[] = [];
  let breakRun = 0;
  const flush = () => {
    const trimmed = trimInlines(current);
    if (trimmed.length) paragraphs.push(trimmed);
    current = [];
    breakRun = 0;
  };
  for (const node of cleaned) {
    if (node.type === "break") {
      breakRun += 1;
      if (breakRun === 1) current.push(node);
      else if (breakRun === 2) {
        if (current[current.length - 1]?.type === "break") current.pop();
        flush();
      }
      continue;
    }
    breakRun = 0;
    current.push(node);
  }
  flush();
  return paragraphs;
}

function trimInlines(inlines: Inline[]): Inline[] {
  const out = [...inlines];
  while (out.length && out[0].type === "break") out.shift();
  while (out.length && out[out.length - 1].type === "break") out.pop();
  const first = out[0];
  if (first?.type === "text") {
    first.value = first.value.replace(/^\s+/, "");
    if (!first.value) out.shift();
  }
  const last = out[out.length - 1];
  if (last?.type === "text") {
    last.value = last.value.replace(/\s+$/, "");
    if (!last.value) out.pop();
  }
  return out;
}

function paragraphBlocks(inlines: Inline[]): Block[] {
  const final = mergeAndTrimInlines(inlines);
  const parts = splitParagraphs(final);
  return parts.map((children) => makeParagraph(children));
}

// For a composite slider, only associate an adjacent row with one label
// and a readout matching the captured value. Never mine surrounding prose.
function numericContext(el: Element) {
  if (!el.matches("[role=slider],input[type=number],input[type=range]")) return;
  const wrapper = el.closest("[data-d-component=slider],[data-w-component]") ?? el;
  const prev = wrapper.previousElementSibling;
  if (
    !prev ||
    hasHiddenMarker(prev) ||
    prev.querySelector("[hidden],script,style,[aria-hidden=true],input")
  )
    return;
  if (
    prev.matches("label:not([for])") &&
    prev.textContent?.trim() &&
    prev.textContent.length <= 128
  )
    return { label: deepText(prev) };
  if (!prev.matches("[data-d-component=row],[data-layout=row],.flex")) return;
  const labels = prev.querySelectorAll("label:not([for])");
  const output = prev.querySelectorAll("p,output");
  if (labels.length !== 1 || output.length !== 1 || (prev.textContent ?? "").length > 200) return;
  const value = deepText(output[0]).match(
    /^([-+]?\d+(?:\.\d+)?)\s*([a-zA-Zµμ°℃%一-龥²³/]{1,12})?$/,
  );
  const raw = el.getAttribute("aria-valuenow") ?? el.getAttribute("value");
  if (!value || !raw || Number(value[1]) !== Number(raw)) return;
  return { label: deepText(labels[0]), unit: value[2] };
}

// Structural attributes are read only from the sanitized tree. Only an explicit
// citation or a badge with source evidence is a reference, not a status label.
const knownComponents = new Set([
  "box",
  "row",
  "column",
  "stack",
  "card",
  "group",
  "grid",
  "grid-item",
  "text",
  "label",
  "caption",
  "badge",
  "title",
  "divider",
  "spacer",
  "list",
  "list-item",
  "table",
  "table-row",
  "table-cell",
  "icon",
  "image",
  "svg",
  "link",
  "math",
  "input",
  "code",
  "slider",
  "pressable",
  "popover-trigger",
  "loading-block",
  "favicon",
]);
function isSource(el: Element) {
  return (
    el.localName === "cite" ||
    el.hasAttribute("data-citation") ||
    (el.getAttribute("data-d-component") === "badge" &&
      !!el.querySelector('[data-d-component="favicon"]'))
  );
}
function structuredChild(el: Element, state: HtmlConvertState, depth: number): Block[] | undefined {
  const component = el.getAttribute("data-d-component") ?? el.getAttribute("data-w-component");
  const badge = component === "badge";
  const cite = isSource(el) || el.matches(".ce-export-doc .ce-reference");
  if (cite) {
    for (const icon of el.querySelectorAll('[data-d-component="favicon"]'))
      state.consumed.add(icon);
    const blocks =
      el.localName === "a"
        ? paragraphBlocks(linkFromElement(el, state, depth + 1))
        : flowFromChildren(el, state, depth + 1);
    const ref = group(
      "reference",
      blocks,
      "html-layout",
      badge ? "source-badge" : el.localName,
      undefined,
      true,
    );
    const evidence = citationEvidence(ref, "");
    if (evidence.missingCount) {
      ref.level = "partial";
      ref.missing = "Incomplete source links";
      state.diagnostics.warn("reference-partial", ref.missing);
    }
    return [ref];
  }
  const unknown = component && !knownComponents.has(component);
  const label = component === "label" && !el.hasAttribute("data-d-list-item-content");
  if (!unknown && !label && !badge && component !== "caption" && component !== "title") return;
  const blocks = flowFromChildren(el, state, depth + 1);
  if (!blocks.length) return [];
  const node = layout(unknown ? "group" : "container", blocks, unknown ? "unknown" : component!);
  node.rule = unknown ? "unknown-component@1" : "component-field@1";
  node.level = unknown ? "partial" : "exact";
  if (unknown) {
    node.missing = "Unknown component, visible content retained";
    state.diagnostics.warn("component-unknown", node.missing);
  }
  return [node];
}

function flowFromChildren(parent: Node, state: HtmlConvertState, depth: number): Block[] {
  if (depth > LIMITS.maxNestingDepth) {
    const text = deepText(parent as Element);
    state.diagnostics.warn("nesting-limit", "内容嵌套层级过深，超出部分已降级为纯文本。");
    return text ? [makeParagraph([{ type: "text", value: text }])] : [];
  }
  const out: Block[] = [];
  let buffer: Inline[] = [];
  const flush = () => {
    if (!buffer.length) return;
    const blocks = paragraphBlocks(buffer);
    buffer = [];
    out.push(...blocks);
  };

  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      pushText(buffer, (child as Text).data);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = tagOf(el);
    if (hasHiddenMarker(el) || state.consumed.has(el)) continue;

    const math = extractMath(el, state);
    if (math) {
      if (math.display) {
        flush();
        out.push({ type: "math", tex: math.tex });
      } else {
        buffer.push({ type: "math", tex: math.tex });
      }
      continue;
    }
    if (tag === "math" || tag === "mjx-container") {
      flush();
      const fallback = deepText(el);
      if (fallback) out.push(makeParagraph([{ type: "text", value: fallback }]));
      continue;
    }

    const key=legend(el,state);
    if(key){flush();out.push(key);continue;}
    if (!SKIP_TAGS.has(tag) && tag !== "svg") {
      const bar = visualBar(el, state.diagnostics);
      if (bar) {
        flush();
        if (el.textContent?.trim()) bar.blocks = flowFromChildren(el, state, depth + 1);
        out.push(bar);
        continue;
      }
    }
    if (
      el.matches(
        "form,fieldset,[data-quiz],[data-question],[role=form],[role=radiogroup],[role=group],[role=tablist],button[aria-expanded][aria-controls]",
      ) ||
      (["div", "section", "article"].includes(tag) &&
        el.querySelector(
          ":scope > label > input[type=radio],:scope > input[type=radio],:scope > [role=radio]",
        ))
    ) {
      const widget = recoverControls(el, state.diagnostics, state.consumed);
      if (widget) {
        flush();
        if (!el.matches("[role=tablist],button"))
          out.push(...flowFromChildren(el, state, depth + 1));
        out.push(widget);
        continue;
      }
      if (el.matches("[role=tablist],button") && !hasHiddenMarker(el)) {
        flush();
        out.push(...flowFromChildren(el, state, depth + 1));
        continue;
      }
    }
    if (tag === "input" && el.getAttribute("type") === "radio" && !hasHiddenMarker(el))
      state.diagnostics.warn("component-incomplete", "无法确定单选组 / Unknown radio group");
    const mermaidSource = el.getAttribute("data-mermaid-source")?.trim();
    if (mermaidSource && tag === "svg" && !hasHiddenMarker(el)) {
      flush();
      out.push({ type: "mermaid", code: mermaidSource });
      state.diagnostics.info("diagram-source", "优先使用图示源码，未保留备用图形与布局。");
      continue;
    }
    if (tag === "svg" && !hasHiddenMarker(el)) {
      flush();
      const geometry = rejectedDiagram(el) ? undefined : readGeometry(el);
      const labels =
        Array.from(el.querySelectorAll("title,text,desc"), deepText).filter(Boolean).join(" · ") ||
        el.getAttribute("aria-label");
      if (!geometry) shouldSkipElement(el, state);
      if (geometry || labels) {
        const block = group(
          "diagram",
          labels ? [makeParagraph([{ type: "text", value: labels }])] : [],
          "svg-primitives",
          "svg",
          geometry ? undefined : "图形超出安全子集，仅保留标签。",
          true,
        );
        if (geometry) block.geometry = geometry;
        out.push(block);
      }
      continue;
    }
    if (el.matches("[data-d-component=divider]") && !el.childNodes.length && !hasHiddenMarker(el)) {
      flush();
      out.push({ type: "thematicBreak" });
      continue;
    }
    if (tag === "input" && el.closest("li") && el.getAttribute("type") === "checkbox") continue;
    const inputType = el.getAttribute("type")?.toLowerCase();
    if (
      (tag === "input" &&
        (inputType === "range" ||
          inputType === "number" ||
          (inputType === "checkbox" && !el.closest("li")))) ||
      ((el.getAttribute("role") === "slider" ||
        (el.getAttribute("role") === "switch" &&
          ["true", "false"].includes(el.getAttribute("aria-checked") ?? ""))) &&
        !SKIP_TAGS.has(tag) &&
        tag !== "svg") ||
      tag === "canvas"
    ) {
      if (hasHiddenMarker(el)) continue;
      flush();
      const ref = el.getAttribute("aria-labelledby");
      const linked = ref ? el.ownerDocument.getElementById(ref) : null;
      const label = linked ?? (el as HTMLInputElement).labels?.[0];
      const neighbor = numericContext(el);
      const aria =
        neighbor?.label ||
        el.getAttribute("aria-label")?.trim() ||
        (label &&
        !hasHiddenMarker(label) &&
        !label.querySelector("script,style,[hidden],[aria-hidden=true]")
          ? deepText(label).slice(0, 128)
          : "");
      const numeric =
        inputType === "number" || inputType === "range" || el.getAttribute("role") === "slider";
      if (numeric) state.numeric = (state.numeric ?? 0) + 1;
      const index = state.numeric;
      const variable = el.getAttribute("data-variable");
      const named = aria.match(/^(?:[^()（）]{1,64}[(（])([A-Za-z]\w{0,23})[)）]$/)?.[1];
      const id = el.getAttribute("name") || el.getAttribute("id");
      const explicit =
        variable ||
        named ||
        (numeric && id && /^[A-Za-z]\w{0,23}$/.test(id) && !/^[A-Za-z]\w*$/.test(aria) ? id : null);
      const conflict = !!(
        variable &&
        (named || (/^[a-zA-Z]$/.test(aria) ? aria : "")) &&
        (named || aria) !== variable
      );
      const fields = [
        "aria-label",
        "aria-checked",
        "aria-valuetext",
        "aria-valuenow",
        "aria-valuemin",
        "aria-valuemax",
        "min",
        "max",
        "step",
        "value",
      ]
        .filter((name) => el.hasAttribute(name))
        .map((name) => name + " = " + el.getAttribute(name));
      if (aria && (neighbor || !el.hasAttribute("aria-label"))) fields.unshift("label = " + aria);
      if (explicit && !conflict) fields.unshift("variable = " + explicit);
      if (conflict)
        state.diagnostics.warn(
          "interaction-conflict",
          "控件名与变量冲突 / Conflicting variable names",
        );
      if (inputType === "checkbox") fields.push(el.hasAttribute("checked") ? "[x]" : "[ ]");
      const missing = "静态快照，仅保留已提供的状态，交互逻辑不可用。";
      const unknownStep =
        el.getAttribute("role") === "slider" &&
        tag !== "input" &&
        !el.hasAttribute("step") &&
        !el.hasAttribute("data-step");
      if (unknownStep)
        state.diagnostics.warn(
          "step-unknown",
          "滑块未提供步长，允许本地连续调整 / Unknown step, continuous local adjustment",
        );
      const blocks = flowFromChildren(el, state, depth + 1);
      if (fields.length)
        blocks.unshift(makeParagraph([{ type: "text", value: fields.join(" · ") }]));
      const snapshot = group(
        "snapshot",
        blocks,
        "control-attributes",
        inputType || el.getAttribute("role") || tag,
        missing,
      );
      if (
        tag !== "canvas" &&
        !conflict &&
        !el.matches(":disabled,[aria-disabled=true],[readonly]")
      ) {
        const checkbox = inputType === "checkbox" || el.getAttribute("role") === "switch";
        const number = (name: string, aria: string) => {
          const s = el.getAttribute(name) ?? el.getAttribute("aria-value" + aria);
          return s?.trim() ? Number(s) : NaN;
        };
        const value = checkbox
          ? Number(el.hasAttribute("checked") || el.getAttribute("aria-checked") === "true")
          : number("value", "now");
        try {
          snapshot.interaction = validateModel({
            version: 1,
            evidence: fields.join(" · ") || "checkbox",
            loss: "State only / 仅控件状态，未知原始逻辑",
            outputs: [],
            controls: [
              {
                id:
                  explicit ||
                  (/^[A-Za-z]\w{0,23}$/.test(aria) && !/^slider$/i.test(aria)
                    ? aria
                    : numeric
                      ? "p" + index
                      : "value"),
                ...(numeric && aria && aria.length <= 128 ? { label: aria } : {}),
                ...(el.hasAttribute("data-unit")
                  ? { unit: el.getAttribute("data-unit") }
                  : neighbor?.unit
                    ? { unit: neighbor.unit }
                    : {}),
                kind: checkbox
                  ? inputType === "checkbox"
                    ? "checkbox"
                    : "switch"
                  : inputType === "number"
                    ? "number"
                    : "range",
                min: checkbox
                  ? 0
                  : inputType === "number" &&
                      !el.hasAttribute("min") &&
                      !el.hasAttribute("aria-valuemin")
                    ? null
                    : number("min", "min"),
                max: checkbox
                  ? 1
                  : inputType === "number" &&
                      !el.hasAttribute("max") &&
                      !el.hasAttribute("aria-valuemax")
                    ? null
                    : number("max", "max"),
                step: unknownStep
                  ? "unknown"
                  : checkbox || (tag === "input" && !el.hasAttribute("step"))
                    ? 1
                    : el.getAttribute("step") === "any"
                      ? "any"
                      : el.hasAttribute("data-step") && !el.hasAttribute("step")
                        ? Number(el.getAttribute("data-step"))
                        : number("step", "step"),
                initial: value,
                value,
              },
            ],
          });
          state.diagnostics.info("interaction-state", "I1 · 控件状态");
        } catch {
          /* Incomplete controls remain static with snapshot-partial. */
        }
      }
      if (!snapshot.interaction) state.diagnostics.warn("snapshot-partial", missing);
      if (numeric && !snapshot.interaction)
        state.diagnostics.warn(
          "numeric-incomplete",
          "数字控件属性缺失、不可用或冲突，可在组件编辑器中修复 / Incomplete numeric control",
        );
      out.push(snapshot);
      continue;
    }
    if (shouldSkipElement(el, state)) continue;

    if (tag === "br") {
      buffer.push({ type: "break" });
      continue;
    }
    if (tag === "hr") {
      flush();
      out.push({ type: "thematicBreak" });
      continue;
    }
    if (tag === "pre") {
      flush();
      const code = blockFromPre(el, state);
      if (code) out.push(code);
      continue;
    }
    if (tag === "table") {
      flush();
      const table = blockFromTable(el, state, depth + 1);
      const kind = el.getAttribute("data-chart");
      const caption = directChildren(el, "caption")[0];
      if (caption) out.push(...flowFromChildren(caption, state, depth + 1));
      if (kind === "stacked" || kind === "bar") {
        const missing =
          table.type === "table" && chartRows(table)
            ? undefined
            : "缺少明确的分类、表头或受支持的数值，仅保留表格。";
        if (missing) state.diagnostics.warn("chart-partial", missing);
        out.push(group(kind, [table], "labelled-table", "table[data-chart]", missing));
      } else out.push(table);
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      flush();
      const list = blockFromList(el, state, depth + 1);
      if (list) out.push(list);
      continue;
    }
    if (tag === "blockquote") {
      flush();
      out.push({ type: "blockquote", blocks: flowFromChildren(el, state, depth + 1) });
      continue;
    }
    if (/^h[1-6]$/.test(tag)) {
      flush();
      const heading = blockFromHeading(el, state, depth + 1);
      if (heading) out.push(metric(el, [makeParagraph(heading.children)]) ?? heading);
      continue;
    }
    if (tag === "dl") {
      flush();
      const entries = blocksFromDefinitionList(el, state, depth + 1);
      if (el.hasAttribute("data-metrics"))
        out.push(group("grid", entries, "definition-list", "dl", undefined, true));
      else out.push(...entries);
      continue;
    }
    if (tag === "details") {
      flush();
      out.push(
        group(
          "details",
          blocksFromDetails(el, state, depth + 1),
          "disclosure",
          el.hasAttribute("open") ? "details[open]" : "details",
          undefined,
          true,
        ),
      );
      continue;
    }
    if (tag === "label" && el.querySelector("input")) {
      flush();
      out.push(...flowFromChildren(el, state, depth + 1));
      continue;
    }
    if (
      tag === "cite" ||
      el.hasAttribute("data-citation") ||
      el.hasAttribute("data-d-component") ||
      el.hasAttribute("data-w-component") ||
      el.classList.contains("ce-reference")
    ) {
      if (isSource(el) && (parent as Element).localName === "p") {
        buffer.push(...inlineFromElement(el, state, depth + 1));
        continue;
      }
      const structured = structuredChild(el, state, depth);
      if (structured) {
        flush();
        out.push(...structured);
        continue;
      }
    }
    if (tag === "figure" || el.getAttribute("data-layout") === "columns") {
      flush();
      const kind = tag === "figure" ? "figure" : "columns";
      out.push(
        group(kind, flowFromChildren(el, state, depth + 1), "html-layout", tag, undefined, true),
      );
      continue;
    }
    if (
      ["span", "strong", "b", "output", "small"].includes(tag) &&
      ((el as HTMLElement).style?.color ||
        el.matches('[data-metric],[class*="text-"]') ||
        el.parentElement?.matches(
          '.flex,.grid,[data-layout=row],[data-layout=grid],[style*="flex"],[style*="grid"]',
        ) ||
        el.querySelector("input[type=number],input[type=range],[role=slider]"))
    ) {
      flush();
      if (el.querySelector("input,[role=slider]"))
        out.push(...flowFromChildren(el, state, depth + 1));
      else {
        const items = paragraphBlocks(inlineFromElement(el, state, depth + 1));
        const value = metric(el, items);
        out.push(...(value ? [value] : items));
      }
      continue;
    }
    if (
      CONTAINER_TAGS.has(tag) ||
      el.matches(
        "[data-layout],[data-d-component=box]:not([data-d-inline]),[data-d-component=row],[data-d-component=grid],[data-d-component=grid-item]",
      )
    ) {
      flush();
      out.push(...flowFromChildren(el, state, depth + 1));
      continue;
    }
    buffer.push(...inlineFromElement(el, state, depth + 1));
  }
  flush();
  const container = parent.nodeType === 1 ? (parent as Element) : null;
  if (container?.matches("div,p,span,output")) {
    const value = metric(container, out);
    if (value) return [value];
  }
  if (
    container?.matches(
      "body,li,div,section,aside,main,article,figure,form,fieldset,[data-layout],[data-d-component=box],[data-d-component=row],[data-d-component=grid],[data-d-component=grid-item],[role=group]",
    )
  ) {
    if(out.some(b=>b.type==="semantic"&&b.rule==="legend@1")&&out.some(b=>b.type==="semantic"&&b.kind==="diagram"))
      return [group("figure",out,"chart-frame",container.localName,undefined,true)];
    if(out.length>=2 && out.length<=16 && container.matches("section,article,div,figure,li") &&
        container.matches(".flex,[style*=flex],[data-layout=row],[data-d-direction=row],.card,[data-card],article,figure,li") &&
        out[0].type==="paragraph" && out[0].children.length===1 &&
        (out[0].children[0].type==="image" || (out[0].children[0].type==="link" && out[0].children[0].children[0]?.type==="image")) &&
        container.querySelector("h2,h3,h4,h5,h6,[data-d-component=title],strong")){
      state.diagnostics.info("media-grouped","保留图文条目 / Grouped media and text");
      return [group("figure",[out[0],layout("container",out.slice(1),"media-body")],"media-entry",container.localName)];
    }
    return recoverSpace(container, out, state.diagnostics);
  }
  return out;
}

export function blocksFromHtmlRoot(
  root: Node,
  diagnostics: DiagnosticsCollector,
  doc: Document,
): Block[] {
  const state = createHtmlState(diagnostics, doc);
  return flowFromChildren(root, state, 0);
}

function expandTextNodeBreaks(parent: Node, doc: Document): void {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as Element;
      const tag = tagOf(el);
      if (tag === "pre" || tag === "textarea" || tag === "code" || el.classList.contains("katex")) {
        continue;
      }
      expandTextNodeBreaks(el, doc);
      continue;
    }
    if (child.nodeType !== Node.TEXT_NODE) continue;
    const data = (child as Text).data;
    if (!data.includes("\n")) continue;
    const parts = data.replace(/\r\n?/g, "\n").split("\n");
    const fragment = doc.createDocumentFragment();
    parts.forEach((part, index) => {
      if (part) fragment.appendChild(doc.createTextNode(part));
      if (index < parts.length - 1) fragment.appendChild(doc.createElement("br"));
    });
    parent.replaceChild(fragment, child);
  }
}

export function expandPreWrappedText(root: Element, doc: Document): void {
  const visit = (el: Element): void => {
    const tag = tagOf(el);
    if (tag === "pre" || tag === "textarea" || el.classList.contains("katex")) return;
    const style = (el as HTMLElement).style;
    const preWrap =
      el.classList.contains("whitespace-pre-wrap") ||
      style?.whiteSpace === "pre-wrap" ||
      style?.whiteSpace === "break-spaces";
    if (preWrap) {
      expandTextNodeBreaks(el, doc);
      return;
    }
    for (const child of Array.from(el.children)) visit(child);
  };
  visit(root);
}

// Markdown emits each HTML comment as a fragment. A complete, standalone
// comment has no visible content. Keep adjacent markup on the sanitizer path.
function readFragment(html: string, state: HtmlConvertState) {
  const value = html.trim();
  if (value.startsWith("<!--") && value.endsWith("-->") && !/[<>]|--/.test(value.slice(4, -3)))
    return;
  const doc = parseHtmlDocument("<!doctype html><html><body>" + html + "</body></html>");
  if (hadUnsafeInput(doc))
    state.diagnostics.warn("unsafe-html-removed", "已移除粘贴内容中的不安全或不可执行元素。");
  return doc;
}

export function blocksFromHtmlFragment(html: string, state: HtmlConvertState): Block[] {
  const doc = readFragment(html, state);
  if (!doc) return [];
  return flowFromChildren(doc.body, state, 0);
}

export function inlineFromHtmlFragment(html: string, state: HtmlConvertState): Inline[] {
  const doc = readFragment(html, state);
  if (!doc) return [];
  const out: Inline[] = [];
  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      pushText(out, (child as Text).data);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      out.push(...inlineFromElement(child as Element, state, 0));
    }
  }
  return mergeAndTrimInlines(out);
}

export function blocksFromHtmlElement(el: Element, state: HtmlConvertState, depth = 0): Block[] {
  return hasHiddenMarker(el) ? [] : flowFromChildren(el, state, depth);
}

function blockFromHeading(
  el: Element,
  state: HtmlConvertState,
  depth: number,
): HeadingBlock | null {
  const inlines = mergeAndTrimInlines(inlineFromChildren(el, state, depth));
  if (!inlines.length) return null;
  const level = Math.min(6, Math.max(1, Number(tagOf(el).slice(1)))) as HeadingBlock["level"];
  return { type: "heading", level, children: inlines };
}

function extractPreLanguage(pre: Element, code: Element | null): string | undefined {
  const candidates: string[] = [];
  for (const el of [code, pre].filter(Boolean) as Element[]) {
    const dataLang = el.getAttribute("data-language") ?? el.getAttribute("data-lang");
    if (dataLang) candidates.push(dataLang);
    const cls = el.getAttribute("class") ?? "";
    for (const token of cls.split(/\s+/)) {
      const match = /^(?:language|lang|highlight-source)-(.+)$/i.exec(token);
      if (match) candidates.push(match[1]);
    }
  }
  if (code) {
    for (const el of Array.from(code.querySelectorAll("[class]"))) {
      const cls = el.getAttribute("class") ?? "";
      const match = /(?:^|\s)(?:language|lang)-([a-z0-9_+#.-]+)(?:\s|$)/i.exec(cls);
      if (match) {
        candidates.push(match[1]);
        break;
      }
    }
  }
  for (const candidate of candidates) {
    const normalized = normalizeLang(candidate);
    if (normalized) return normalized;
  }
  return undefined;
}

function extractPreText(pre: Element, code: Element | null): string {
  const target = code ?? pre;
  const lineNodes = target.querySelectorAll(".line");
  let text: string;
  if (lineNodes.length > 0) {
    text = Array.from(lineNodes)
      .filter((node) => !hasHiddenMarker(node))
      .map(visibleText)
      .join("\n");
  } else {
    text = visibleText(target);
  }
  text = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/^\uFEFF/, "");
  if (text.endsWith("\n")) text = text.slice(0, -1);
  return text;
}

function blockFromPre(el: Element, state: HtmlConvertState): Block | null {
  const codeEl = el.querySelector("code");
  const code = extractPreText(el, codeEl);
  if (!code.trim()) return null;
  const lang = extractPreLanguage(el, codeEl);
  state.diagnostics.info("code-language", "代码块已保留缩进与语言标记。", lang ?? "未标注语言");
  return {
    type: "code",
    ...(lang ? { lang } : {}),
    code,
  };
}

function directChildren(el: Element, ...names: string[]): Element[] {
  return Array.from(el.children).filter(
    (child) => !hasHiddenMarker(child) && names.includes(tagOf(child)),
  );
}

function blockFromList(el: Element, state: HtmlConvertState, depth: number): ListBlock | null {
  const ordered = tagOf(el) === "ol";
  const startAttr = Number.parseInt(el.getAttribute("start") ?? "", 10);
  const start = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
  const items: ListItem[] = [];
  for (const li of directChildren(el, "li")) {
    let checked: boolean | null = null;
    const checkbox = Array.from(li.querySelectorAll('input[type="checkbox"]')).find(
      (input) => input.closest("li") === li,
    );
    if (checkbox) {
      checked = checkbox.hasAttribute("checked") || (checkbox as HTMLInputElement).checked === true;
    }
    const blocks = flowFromChildren(li, state, depth + 1);
    items.push({ checked, blocks });
  }
  if (!items.length) return null;
  const tight = items.every(
    (item) => item.blocks.filter((block) => block.type !== "list").length <= 1,
  );
  return { type: "list", ordered, start, tight, items };
}

function parseSpan(value: string | null | undefined, max: number): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 1) return undefined;
  return Math.min(max, parsed);
}

function cellAlign(cell: Element): Align {
  const alignAttr = (cell.getAttribute("align") ?? "").toLowerCase();
  if (alignAttr === "left" || alignAttr === "center" || alignAttr === "right") return alignAttr;
  const style = (cell as HTMLElement).style;
  const textAlign = style?.textAlign?.toLowerCase();
  if (textAlign === "left" || textAlign === "center" || textAlign === "right") return textAlign;
  return null;
}

function collectTableRows(table: Element): Element[] {
  const rows: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = tagOf(child);
    if (hasHiddenMarker(child)) continue;
    if (tag === "tr") rows.push(child);
    else if (tag === "thead" || tag === "tbody" || tag === "tfoot") {
      for (const tr of Array.from(child.children)) {
        if (!hasHiddenMarker(tr) && tagOf(tr) === "tr") rows.push(tr);
      }
    }
  }
  return rows;
}

function blockFromTable(el: Element, state: HtmlConvertState, depth: number): Block {
  const rowEls = collectTableRows(el);
  const rows: TableRow[] = [];
  const align: Align[] = [];
  let totalCells = 0;
  for (const tr of rowEls) totalCells += directChildren(tr, "td", "th").length;
  if (state.tableCells + totalCells > LIMITS.maxTableCells) {
    state.diagnostics.warn("table-limit", "表格单元格总数超过处理上限，已按纯文本保留该表格。");
    const text = deepText(el);
    return text ? makeParagraph([{ type: "text", value: text }]) : { type: "thematicBreak" };
  }
  state.tableCells += totalCells;

  for (const tr of rowEls) {
    const cellEls = directChildren(tr, "td", "th");
    if (!cellEls.length) continue;
    const inHead = tr.parentElement ? tagOf(tr.parentElement) === "thead" : false;
    const cells: TableCell[] = [];
    for (const cellEl of cellEls) {
      const header = tagOf(cellEl) === "th" || inHead;
      const cell: TableCell = {
        header,
        align: cellAlign(cellEl),
        blocks: flowFromChildren(cellEl, state, depth + 1),
      };
      const colspan = parseSpan(cellEl.getAttribute("colspan"), LIMITS.maxColspan);
      const rowspan = parseSpan(cellEl.getAttribute("rowspan"), LIMITS.maxRowspan);
      if (colspan) cell.colspan = colspan;
      if (rowspan) cell.rowspan = rowspan;
      if (align.length <= cells.length) align.push(cell.align);
      cells.push(cell);
    }
    const header = inHead || cells.every((cell) => cell.header);
    rows.push({ header, cells });
  }
  if (!rows.length) {
    const text = deepText(el);
    return text ? makeParagraph([{ type: "text", value: text }]) : { type: "thematicBreak" };
  }
  return { type: "table", align, rows } satisfies TableBlock;
}

function blocksFromDefinitionList(el: Element, state: HtmlConvertState, depth: number): Block[] {
  const out: Block[] = [];
  for (const child of Array.from(el.children)) {
    const tag = tagOf(child);
    if (hasHiddenMarker(child)) continue;
    if (tag === "dt") {
      const inlines = mergeAndTrimInlines(inlineFromChildren(child, state, depth));
      if (inlines.length) out.push(makeParagraph([{ type: "strong", children: inlines }]));
    } else if (tag === "dd") {
      out.push(...flowFromChildren(child, state, depth + 1));
    }
  }
  return out;
}

function blocksFromDetails(el: Element, state: HtmlConvertState, depth: number): Block[] {
  const out: Block[] = [];
  const summary = directChildren(el, "summary")[0];
  if (summary) {
    const inlines = mergeAndTrimInlines(inlineFromChildren(summary, state, depth));
    if (inlines.length) out.push(makeParagraph([{ type: "strong", children: inlines }]));
  }
  if (summary) state.consumed.add(summary);
  out.push(...flowFromChildren(el, state, depth + 1));
  return out;
}

export { flowFromChildren as htmlFlowFromChildren, createHtmlState as htmlState };
