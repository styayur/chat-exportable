import type { Patch } from "../core/incremental";
import { chartRows } from "../core/recovery";
import { createDiagram } from "../core/geometry";
import { mount } from "../core/interaction/runtime";
import type { RenderLabels, RenderMode } from "./labels";
import { getRenderLabels } from "./labels";
import { DiagnosticsCollector } from "../core/diagnostics";
import { roleLabel, truncateText, walkBlocks } from "../core/ir";
import { LIMITS } from "../core/limits";
import { sanitizeHref, sanitizeMermaidSvg } from "../core/sanitize";
import type {
  Block,
  Conversation,
  ImageInline,
  Inline,
  Message,
  RenderTimings,
  TableBlock,
  TableCell,
} from "../core/types";
import { getHighlighter, type Highlighter } from "./highlighter";
import { renderMathToHtml } from "./math";
import { renderMermaidSvg, type MermaidResult } from "./mermaid";

export interface RenderOptions {
  mode: RenderMode;
  locale: "zh" | "en";
  labels?: Partial<RenderLabels>;
  highlight?: boolean;
  signal?: AbortSignal;
  patch?: Patch;
  progressive?: boolean;
  messageOffset?: number;
  highlighter?: Highlighter;
  mermaidRenderer?: (code: string) => Promise<MermaidResult>;
}

export interface RenderResult {
  timings: RenderTimings;
  issues: DiagnosticsCollector;
}

interface RenderContext {
  mode: RenderMode;
  locale: "zh" | "en";
  labels: RenderLabels;
  issues: DiagnosticsCollector;
  highlighter: Highlighter | null;
  highlighted: Map<string, string>;
  baseClass: string;
  headingCounter: number;
  mathRendered: number;
  codeBlocksHighlighted: number;
  codeBlocksPlain: number;
}

interface MermaidTask {
  figure: HTMLElement;
  code: string;
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function make<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function displayUrl(src: string): string {
  try {
    return truncateText(new URL(src).href, 72);
  } catch {
    return truncateText(src, 72);
  }
}

export async function renderConversationInto(
  container: HTMLElement,
  conversation: Conversation,
  options: RenderOptions,
): Promise<RenderResult> {
  const start = now();
  const doc = container.ownerDocument;
  const labels: RenderLabels = { ...getRenderLabels(options.locale), ...(options.labels ?? {}) };
  const issues = new DiagnosticsCollector();
  const ctx: RenderContext = {
    mode: options.mode,
    locale: options.locale,
    labels,
    issues,
    highlighter: null,
    highlighted: new Map(),
    baseClass: "ce-article",
    headingCounter: 0,
    mathRendered: 0,
    codeBlocksHighlighted: 0,
    codeBlocksPlain: 0,
  };

  options.signal?.throwIfAborted();
  const patch = options.patch;
  const body = patch && container.querySelector<HTMLElement>(".ce-message-body");
  const blocks = conversation.messages[0]?.blocks;
  if (
    patch &&
    body &&
    options.mode === "app" &&
    conversation.messages.length === 1 &&
    body.children.length === blocks.length - patch.inserted.length + patch.remove &&
    patch.inserted.every(
      (b) =>
        (b.type === "heading" || b.type === "paragraph") &&
        b.children.every((n) => n.type === "text" || n.type === "strong"),
    )
  ) {
    const fragment = renderBlocks(doc, patch.inserted, ctx, []);
    for (let n = 0; n < patch.remove; n++) body.children[patch.start].remove();
    body.insertBefore(fragment, body.children[patch.start] ?? null);
    let count = 0;
    for (const h of body.querySelectorAll<HTMLElement>(".ce-heading")) {
      const id = "ce-h-" + ++count;
      if (h.id !== id) {
        h.id = id;
        h.dataset.ceHeading = String(count);
      }
    }
    const renderMs = now() - start;
    return {
      timings: {
        renderMs,
        totalMs: renderMs,
        codeBlocksHighlighted: 0,
        codeBlocksPlain: 0,
        mermaidRendered: 0,
        mermaidFailed: 0,
        mathRendered: 0,
      },
      issues,
    };
  }
  if (options.highlight !== false && conversation.stats.codeBlockCount) {
    try {
      ctx.highlighter = options.highlighter ?? (await getHighlighter());
      const langs = new Set<string>();
      for (const message of conversation.messages) {
        walkBlocks(message.blocks, (block) => {
          if (block.type === "code" && block.highlight !== false && block.lang) {
            langs.add(block.lang);
          }
        });
      }
      await Promise.all([...langs].map((lang) => ctx.highlighter?.prepare(lang)));
    } catch (error) {
      ctx.highlighter = null;
      issues.warn(
        "highlight-init-failed",
        "Syntax highlighter failed to load; code is shown as plain text.",
        (error as Error).message,
      );
    }
  }

  const fragment = doc.createDocumentFragment();
  const mermaidTasks: MermaidTask[] = [];
  const multi = conversation.messages.length > 1;

  const progressive = options.progressive !== false && options.mode === "app" &&
    (conversation.messages.length > 80 || conversation.messages.reduce((n, m) => n + m.blocks.length, 0) > 400);
  let visible = false;
  let units = 0;
  let lastYield = now();
  // Paint a short first viewport. Keep subsequent batches detached so an
  // input event can cancel work without relaying out the entire article.
  async function yieldBatch() {
    options.signal?.throwIfAborted();
    if (!visible) {
      container.replaceChildren(fragment);
      visible = true;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
    options.signal?.throwIfAborted();
    lastYield = now();
  }
  for (const [index, message] of conversation.messages.entries()) {
    const chunk = progressive ? (visible ? 96 : 12) : Infinity;
    const section = renderMessage(doc, message.blocks.length > chunk
      ? { ...message, blocks: message.blocks.slice(0, chunk) } : message,
      index+(options.messageOffset??0), multi, ctx, mermaidTasks);
    fragment.append(section);
    units += 1 + Math.min(chunk, message.blocks.length);
    if (progressive && (!visible ? units >= 12 : now() - lastYield >= 32)) await yieldBatch();
    if (message.blocks.length > chunk) {
      const rest = doc.createDocumentFragment();
      for (let at = chunk; at < message.blocks.length; at += 96) {
        rest.append(renderBlocks(doc, message.blocks.slice(at, at + 96), ctx, mermaidTasks));
        if (now() - lastYield >= 32) await yieldBatch();
      }
      section.querySelector(".ce-message-body")!.append(rest);
    }
  }
  options.signal?.throwIfAborted();
  if (visible) container.append(fragment);
  else container.replaceChildren(fragment);

  const mermaidRenderer = options.mermaidRenderer ?? renderMermaidSvg;
  let mermaidRendered = 0;
  let mermaidFailed = 0;
  for (const task of mermaidTasks) {
    options.signal?.throwIfAborted();
    try {
      const result = await mermaidRenderer(task.code);
      options.signal?.throwIfAborted();
      if (!result.ok) {
        mermaidFailed += 1;
        issues.warn(
          "mermaid-render-failed",
          "Mermaid diagram could not be rendered; its source was preserved.",
          result.error,
        );
        renderMermaidFallback(doc, task.figure, task.code, labels);
        continue;
      }
      const safeSvg = sanitizeMermaidSvg(result.svg);
      if (!safeSvg || !safeSvg.includes("<svg") || safeSvg.length > LIMITS.maxRenderedSvgChars) {
        mermaidFailed += 1;
        issues.warn(
          "mermaid-render-failed",
          "Mermaid diagram output was rejected by the sanitizer or exceeded the size limit.",
        );
        renderMermaidFallback(doc, task.figure, task.code, labels);
        continue;
      }
      const canvas = make(doc, "div", "ce-mermaid-canvas");
      canvas.innerHTML = safeSvg;
      task.figure.replaceChildren(canvas);
      task.figure.dataset.ceMermaidState = "ready";
      mermaidRendered += 1;
    } catch (error) {
      options.signal?.throwIfAborted();
      mermaidFailed += 1;
      issues.warn(
        "mermaid-render-failed",
        "Mermaid diagram could not be rendered; its source was preserved.",
        (error as Error).message,
      );
      renderMermaidFallback(doc, task.figure, task.code, labels);
    }
  }

  const elapsed = now() - start;
  return {
    timings: {
      renderMs: Math.round(elapsed * 100) / 100,
      totalMs: Math.round(elapsed * 100) / 100,
      codeBlocksHighlighted: ctx.codeBlocksHighlighted,
      codeBlocksPlain: ctx.codeBlocksPlain,
      mermaidRendered,
      mermaidFailed,
      mathRendered: ctx.mathRendered,
    },
    issues,
  };
}

function renderMermaidFallback(
  doc: Document,
  figure: HTMLElement,
  code: string,
  labels: RenderLabels,
): void {
  figure.dataset.ceMermaidState = "error";
  const wrap = make(doc, "div", "ce-mermaid-fallback");
  wrap.title = labels.mermaidError;
  const pre = make(doc, "pre", "ce-code-pre ce-code-plain");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", labels.codeLabel);
  const codeEl = make(doc, "code", undefined, code);
  pre.appendChild(codeEl);
  wrap.append(pre);
  figure.replaceChildren(wrap);
}

function roleText(message: Message, ctx: RenderContext): string {
  if (message.role === "unknown" && message.roleLabel?.trim()) return message.roleLabel.trim();
  return roleLabel(message.role, ctx.locale);
}

function renderMessage(
  doc: Document,
  message: Message,
  index: number,
  multi: boolean,
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): HTMLElement {
  const section = make(doc, "section", `ce-message ce-message--${message.role}`);
  section.dataset.ceMessage = String(index + 1);
  section.id = `ce-msg-${index + 1}`;
  if (multi) section.classList.add("ce-message--thread");
  if (!multi && message.role === "unknown" && !message.roleLabel) {
    section.classList.add("ce-message--bare");
  }
  if (message.collapsed && ctx.mode === "app") section.classList.add("is-collapsed");

  const showRole =
    multi ||
    message.role !== "unknown" ||
    Boolean(message.roleLabel?.trim()) ||
    ctx.mode === "export";
  const showHeader =
    showRole &&
    !(ctx.mode === "export" && !multi && message.role === "unknown" && !message.roleLabel);
  if (showHeader || ctx.mode === "app") {
    const header = make(doc, "header", "ce-message-head");
    if (showHeader) {
      const role = make(doc, "span", "ce-message-role", roleText(message, ctx));
      header.appendChild(role);
    }
    if (ctx.mode === "app") {
      const actions = make(doc, "div", "ce-message-actions");
      const copy = make(doc, "button", "ce-msg-action", ctx.labels.copy);
      copy.type = "button";
      copy.dataset.ceAction = "copy-message";
      copy.dataset.ceMessageIndex = String(index);
      copy.setAttribute("aria-label", `${ctx.labels.copy}: ${roleText(message, ctx)}`);
      const toggle = make(
        doc,
        "button",
        "ce-msg-action ce-collapse-toggle",
        message.collapsed ? ctx.labels.expand : ctx.labels.collapse,
      );
      toggle.type = "button";
      toggle.dataset.ceAction = "toggle-collapse";
      toggle.dataset.ceMessageIndex = String(index);
      toggle.setAttribute("aria-expanded", String(!message.collapsed));
      toggle.setAttribute("aria-controls", `ce-msg-body-${index + 1}`);
      actions.append(copy, toggle);
      header.appendChild(actions);
    }
    section.appendChild(header);
  }

  const body = make(doc, "div", "ce-message-body");
  body.id = `ce-msg-body-${index + 1}`;
  body.appendChild(renderBlocks(doc, message.blocks, ctx, mermaidTasks));
  section.appendChild(body);
  return section;
}

function renderBlocks(
  doc: Document,
  blocks: readonly Block[],
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  for (const block of blocks) {
    const node = renderBlock(doc, block, ctx, mermaidTasks);
    if (node) fragment.appendChild(node);
  }
  return fragment;
}

function renderBlock(
  doc: Document,
  block: Block,
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): Node | null {
  switch (block.type) {
    case "paragraph": {
      if (block.children.length === 1 && block.children[0].type === "image") {
        return renderImage(doc, block.children[0], ctx, true);
      }
      const p = make(doc, "p", "ce-p");
      appendInlines(doc, p, block.children, ctx);
      return p;
    }
    case "heading": {
      const tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      ctx.headingCounter += 1;
      const heading = make(doc, tag, "ce-heading");
      heading.id = `ce-h-${ctx.headingCounter}`;
      heading.dataset.ceHeading = String(ctx.headingCounter);
      heading.dataset.ceLevel = String(block.level);
      appendInlines(doc, heading, block.children, ctx);
      return heading;
    }
    case "list":
      return renderList(doc, block, ctx, mermaidTasks);
    case "semantic": {
      const box = make(doc, "div", "ce-rich ce-" + block.kind);
      if (block.layout) {
        const l = block.layout;
        box.className = "ce-space ce-space-" + l.kind + " ce-axis-" + l.axis;
        box.setAttribute("role", l.kind === "divider" ? "separator" : "group");
        if (l.label) box.setAttribute("aria-label", l.label);
        if (l.emphasis) box.classList.add("ce-emphasis");
        if (l.tone) box.classList.add("ce-number", "ce-tone-" + l.tone);
        if (l.spread) box.classList.add("ce-spread");
        if (l.arrow) box.append(l.arrow);
        box.style.setProperty(
          "--ce-cols",
          String(
            l.kind === "row" || l.kind === "branch"
              ? Math.min(12, block.blocks.length || 1)
              : l.columns,
          ),
        );
        box.style.setProperty("--ce-span", String(l.span));
        box.style.textAlign = l.arrow ? "center" : l.align === "stretch" ? "inherit" : l.align;
        if (l.label) box.append(make(doc, "strong", "ce-space-title", l.label));
        if(l.swatch){
          const marker=make(doc,"span","ce-swatch");
          marker.style.backgroundColor=l.swatch;
          box.classList.add("ce-series");
          box.append(marker);
        }
        if (l.segments) {
          const track = make(doc, "div", "ce-share");
          track.setAttribute("role", "img");
          const captions = l.segments.map(({ tone, percent }) => {
            const part = make(doc, "span", "ce-tone-" + tone);
            part.style.width = percent + "%";
            part.title = Number(percent.toFixed(4)) + "%";
            track.append(part);
            return part.title;
          });
          track.setAttribute("aria-label", [l.label, ...captions].filter(Boolean).join(" · "));
          box.append(track);
        }
        box.append(renderBlocks(doc, block.blocks, ctx, mermaidTasks));
        if (block.rule==="component-field@1") {
          if(block.source==="caption") box.classList.add("ce-field-caption");
          if(block.source==="badge") box.classList.add("ce-field-badge");
          if(block.source==="label" || block.source==="title") box.classList.add("ce-field-label");
        }
        if(ctx.mode==="export") box.dataset.layout=l.kind;
        return box;
      }
      box.dataset.recovery = block.kind + ":" + block.level;
      if (block.interaction) {
        const root = make(doc, "div");
        mount(root, block.interaction, ctx.mode === "app", ctx.locale === "zh");
        if (ctx.mode === "export") root.dataset.ceWidget = "";
        box.append(root);
      }
      if(block.rule==="legend@1") box.classList.add("ce-legend");
      if(block.rule==="chart-frame@1") box.classList.add("ce-chart-frame");
      if(block.rule==="media-entry@1") box.classList.add("ce-media-entry");
      if (block.geometry) {
        const svg = createDiagram(doc, block.geometry);
        if (svg) {
          svg.setAttribute("role","img");
          if(!svg.hasAttribute("aria-label"))svg.setAttribute("aria-label",svg.querySelector("title")?.textContent|| (ctx.locale==="zh"?"图示":"Diagram"));
          box.append(svg);
          if(block.rule==="svg-primitives@1"&&block.blocks.length===1&&block.blocks[0].type==="paragraph"&&block.blocks[0].children.every(n=>n.type==="text")){
            const labels=make(doc,"details","ce-chart-labels");
            labels.append(make(doc,"summary",undefined,ctx.locale==="zh"?"图中标注":"Chart labels"),renderBlocks(doc,block.blocks,ctx,mermaidTasks));
            box.append(labels);
            return box;
          }
        }
        else ctx.issues.warn("svg-ignored", "无法安全显示图示。");
      }
      const table = block.blocks[0];
      if (
        (block.kind === "stacked" || block.kind === "bar") &&
        table?.type === "table" &&
        block.level !== "partial"
      ) {
        const data = chartRows(table);
        if (data) {
          const [headers, ...rows] = data;
          const sums = rows.map((row) =>
            block.kind === "stacked"
              ? row.slice(1).reduce((sum, n) => sum + Number(n), 0)
              : Math.max(...row.slice(1).map(Number)),
          );
          const max = Math.max(...sums);
          const chart = make(doc, "div", "ce-bars");
          chart.setAttribute("aria-hidden", "true"); // exact accessible data follows
          chart.append(make(doc, "small", "ce-legend", headers.slice(1).join(" / ")));
          for (const [name, ...values] of rows) {
            const row = make(doc, "div", "ce-bar-row");
            row.append(make(doc, "span", "ce-bar-name", name));
            const track = make(doc, "div", "ce-track");
            values.forEach((v, i) => {
              const part = make(doc, "span", "ce-segment");
              part.style.width = (max ? (Number(v) / max) * 100 : 0) + "%";
              part.classList.add("ce-series-" + i);
              part.title = headers[i + 1].slice(0, 80) + " · " + v;
              track.append(part);
            });
            row.append(track, make(doc, "span", "ce-bar-values", values.join(" / ")));
            chart.append(row);
          }
          if (ctx.mode === "app" && rows.length > 1) {
            const filter = make(doc, "input");
            filter.type = "search";
            filter.placeholder = ctx.locale === "zh" ? "筛选图表" : "Filter chart";
            filter.setAttribute("aria-label", filter.placeholder);
            filter.addEventListener("input", () => {
              const query = filter.value.trim().toLowerCase();
              chart.querySelectorAll<HTMLElement>(".ce-bar-row").forEach((row, i) => {
                row.hidden = !rows[i][0].toLowerCase().includes(query);
              });
            });
            box.append(filter);
          }
          box.append(chart);
        }
      }
      const body = renderBlocks(doc, block.blocks, ctx, mermaidTasks);
      if (
        block.interaction?.version === 1 &&
        (block.source === "numeric-group" ||
          block.source === "user-binding" ||
          block.rule === "control-attributes@1")
      ) {
        if (body.childNodes.length) {
          const details = make(doc, "details");
          details.append(
            make(
              doc,
              "summary",
              undefined,
              ctx.locale === "zh" ? "原始读数与声明" : "Captured values and declarations",
            ),
            body,
          );
          box.append(details);
        }
        return box;
      }
      if (block.rule === "metric-lines@1") box.classList.add("ce-observations");
      if (block.kind === "reference" && block.rule === "source-list@1" && body.firstChild) {
        const details = make(doc, "details");
        const summary = make(doc, "summary");
        summary.append(body.firstChild);
        details.append(summary, body);
        box.append(details);
      } else if (block.kind === "details" && body.firstChild) {
        const details = make(doc, "details");
        details.open = block.source === "details[open]" || ctx.mode === "export";
        const summary = make(doc, "summary");
        summary.append(body.firstChild);
        details.append(summary, body);
        box.append(details);
      } else box.append(body);
      if (block.kind === "figure" && block.rule === "image-link@1" && table?.type === "paragraph") {
        const image = table.children[0];
        const href =
          image?.type === "image" && image.kind === "remote" ? sanitizeHref(image.src) : null;
        if (href) {
          const link = make(
            doc,
            "a",
            "ce-source",
            ctx.locale === "zh" ? "打开图片来源" : "Open image source",
          );
          link.href = href;
          link.rel = "noopener noreferrer";
          link.target = "_blank";
          box.append(link);
        }
      }
      if (block.rule==="repeated-figure@1") box.classList.add("ce-figure-group");
      if (block.kind==="reference" && !box.hasChildNodes()) box.hidden=true;
      return box;
    }
    case "blockquote": {
      const quote = make(doc, "blockquote", "ce-quote");
      if(block.footnote)quote.append("["+block.footnote+"] ");
      quote.appendChild(renderBlocks(doc, block.blocks, ctx, mermaidTasks));
      return quote;
    }
    case "code":
      return renderCode(doc, block, ctx);
    case "math":
      return renderMathBlock(doc, block.tex, block.fallback === true, ctx);
    case "table":
      return renderTable(doc, block, ctx, mermaidTasks);
    case "thematicBreak":
      return make(doc, "hr", "ce-hr");
    case "mermaid": {
      const figure = make(doc, "figure", "ce-mermaid");
      figure.dataset.ceMermaidState = "pending";
      figure.setAttribute("aria-label", ctx.labels.mermaidLabel);
      const loading = make(doc, "div", "ce-mermaid-loading", "…");
      figure.appendChild(loading);
      mermaidTasks.push({ figure, code: block.code });
      return figure;
    }
  }
}

function appendInlines(
  doc: Document,
  parent: Node,
  inlines: readonly Inline[],
  ctx: RenderContext,
): void {
  for (const node of inlines) {
    const rendered = renderInline(doc, node, ctx);
    if (rendered) parent.appendChild(rendered);
  }
}

function wrapInline(
  doc: Document,
  tag: keyof HTMLElementTagNameMap,
  className: string,
  children: readonly Inline[],
  ctx: RenderContext,
): Node {
  const el = make(doc, tag, className);
  appendInlines(doc, el, children, ctx);
  return el;
}

function renderInline(doc: Document, node: Inline, ctx: RenderContext): Node | null {
  switch (node.type) {
    case "text":
      return doc.createTextNode(node.value);
    case "strong":
      return wrapInline(doc, "strong", "ce-strong", node.children, ctx);
    case "emphasis":
      if(node.citation)return wrapInline(doc,"cite","ce-inline-source",node.children,ctx);
      return wrapInline(doc, "em", "ce-em", node.children, ctx);
    case "delete":
      return wrapInline(doc, "del", "ce-del", node.children, ctx);
    case "sub":
      return wrapInline(doc, "sub", "ce-sub", node.children, ctx);
    case "sup":
      return wrapInline(doc, "sup", "ce-sup", node.children, ctx);
    case "mark":
      return wrapInline(doc, "mark", "ce-mark", node.children, ctx);
    case "kbd":
      return wrapInline(doc, "kbd", "ce-kbd", node.children, ctx);
    case "inlineCode": {
      const code = make(doc, "code", "ce-inline-code", node.value);
      return code;
    }
    case "break":
      return doc.createElement("br");
    case "math":
      return renderMathInline(doc, node.tex, node.fallback === true, ctx);
    case "link": {
      const href = sanitizeHref(node.href);
      if (!href) return wrapInline(doc, "span", "ce-link-fallback", node.children, ctx);
      const anchor = make(doc, "a", "ce-link");
      anchor.setAttribute("href", href);
      if (node.title) anchor.title = node.title;
      const external = /^https?:\/\//i.test(href);
      if (external) {
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer nofollow";
      }
      anchor.setAttribute("referrerpolicy", "no-referrer");
      appendInlines(doc, anchor, node.children, ctx);
      return anchor;
    }
    case "image":
      return renderImage(doc, node, ctx, false);
    case "attachment":
      return renderAttachment(doc, node, ctx);
  }
}

function renderAttachment(
  doc: Document,
  node: Extract<Inline, { type: "attachment" }>,
  ctx: RenderContext,
): Node {
  const badge = make(doc, "span", "ce-attachment-kind", ctx.labels.attachment);
  const name = make(doc, "span", "ce-attachment-name", node.name);
  if (node.available && node.href) {
    const safe = sanitizeHref(node.href);
    if (safe && /^https?:\/\//i.test(safe)) {
      const anchor = make(doc, "a", "ce-attachment ce-attachment-link");
      anchor.href = safe;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer nofollow";
      anchor.setAttribute("referrerpolicy", "no-referrer");
      anchor.append(badge, name);
      return anchor;
    }
  }
  const span = make(doc, "span", "ce-attachment ce-attachment-missing");
  span.title = ctx.labels.attachmentUnavailable;
  span.append(badge,name);
  return span;
}

function renderImage(doc: Document, node: ImageInline, ctx: RenderContext, block: boolean): Node {
  const tag = block ? "figure" : "span";
  const wrapper = make(doc, tag, "ce-image");
  if (!block) wrapper.classList.add("ce-image--inline");

  if (node.kind === "data" && node.src) {
    wrapper.classList.add("ce-image--data");
    const img = make(doc, "img", "ce-img");
    img.src = node.src;
    img.alt = node.alt;
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    img.setAttribute("referrerpolicy", "no-referrer");
    if (node.title) img.title = node.title;
    wrapper.appendChild(img);
    if (node.title) wrapper.appendChild(make(doc, "figcaption", "ce-image-caption", node.title));
    return wrapper;
  }

  if (node.kind === "remote" && node.src) {
    const safe = sanitizeHref(node.src);
    if (safe && /^https?:\/\//i.test(safe)) {
      wrapper.classList.add("ce-image--external");
      if (ctx.mode === "app") {
        wrapper.dataset.ceSrc = safe;
        wrapper.dataset.ceAlt = node.alt;
      }
      const media = make(doc, "span", "ce-media");
      const head = make(doc, "span", "ce-media-head");
      head.appendChild(make(doc, "span", "ce-media-icon"));
      const title = ctx.mode === "app" ? ctx.labels.externalImage : ctx.labels.externalImageExport;
      head.title = title;
      head.dataset.ceGenerated="";
      head.appendChild(make(doc, "span", "ce-media-title", ctx.locale==="zh"?"图片":"Image"));
      media.appendChild(head);
      media.appendChild(make(doc, "code", "ce-media-url", displayUrl(safe)));
      if(ctx.mode==="export"&&block){
        const link=make(doc,"a","ce-media-alt",node.alt||(ctx.locale==="zh"?"图片":"Image"));
        link.href=safe;
        link.rel="noopener noreferrer";
        media.append(link);
      }else if (node.alt) media.appendChild(make(doc, "span", "ce-media-alt", node.alt));
      if (ctx.mode === "app") {
        const button = make(doc, "button", "ce-media-button", ctx.labels.loadImage);
        button.type = "button";
        button.dataset.ceImageLoad = "true";
        button.setAttribute("aria-label", `${ctx.labels.loadImage}: ${displayUrl(safe)}`);
        media.appendChild(button);
      }
      wrapper.appendChild(media);
      return wrapper;
    }
  }

  wrapper.classList.add("ce-image--blocked");
  const media = make(doc, "span", "ce-media");
  const head = make(doc, "span", "ce-media-head");
  head.appendChild(make(doc, "span", "ce-media-icon ce-media-icon--blocked"));
  head.title = ctx.labels.imageBlocked;
  media.appendChild(head);
  if (node.alt) media.appendChild(make(doc, "span", "ce-media-alt", node.alt));
  wrapper.appendChild(media);
  return wrapper;
}

function renderList(
  doc: Document,
  block: Extract<Block, { type: "list" }>,
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): HTMLElement {
  const list = make(doc, block.ordered ? "ol" : "ul", "ce-list");
  if (block.ordered && block.start !== 1) list.setAttribute("start", String(block.start));
  const hasTask = block.items.some((item) => item.checked !== null);
  if (hasTask) list.classList.add("ce-task-list");
  block.items.forEach((item) => {
    const li = make(doc, "li", "ce-li");
    if (item.checked !== null) {
      li.classList.add("ce-task-item");
      const mark = make(doc, "span", "ce-task-mark");
      if (item.checked) mark.classList.add("is-checked");
      mark.setAttribute("role", "img");
      mark.setAttribute("aria-label", item.checked ? ctx.labels.taskDone : ctx.labels.taskOpen);
      li.appendChild(mark);
    }
    li.appendChild(renderBlocks(doc, item.blocks, ctx, mermaidTasks));
    list.appendChild(li);
  });
  return list;
}

function renderCode(
  doc: Document,
  block: Extract<Block, { type: "code" }>,
  ctx: RenderContext,
): HTMLElement {
  const figure = make(doc, "div", "ce-code");
  const lang = block.lang?.toLowerCase();
  if (block.title || lang) {
    const head = make(doc, "div", "ce-code-head");
    if (block.title) head.appendChild(make(doc, "span", "ce-code-title", block.title));
    if (lang) head.appendChild(make(doc, "span", "ce-code-lang", lang));
    figure.appendChild(head);
  }
  const scroller = make(doc, "div", "ce-code-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute(
    "aria-label",
    lang ? `${ctx.labels.codeLabel}: ${lang}` : ctx.labels.codeLabel,
  );

  let highlighted: string | null = null;
  if (block.highlight !== false && ctx.highlighter && lang) {
    try {
      if (ctx.highlighter.supports(lang)) {
        const key = lang + "\0" + block.code;
        highlighted = ctx.highlighted.get(key) ?? ctx.highlighter.highlight(block.code, lang);
        if (highlighted && highlighted.length <= 100000 && ctx.highlighted.size < 64)
          ctx.highlighted.set(key, highlighted);
      }
    } catch (error) {
      ctx.issues.warn(
        "highlight-failed",
        "A code block could not be highlighted; its source is shown as plain text.",
        (error as Error).message,
      );
      highlighted = null;
    }
  }
  if (highlighted) {
    scroller.innerHTML = highlighted;
    const pre = scroller.querySelector("pre");
    if (pre) {
      pre.classList.add("ce-code-pre");
      pre.setAttribute("data-language", lang ?? "");
    }
    ctx.codeBlocksHighlighted += 1;
  } else {
    const pre = make(doc, "pre", "ce-code-pre ce-code-plain");
    if (lang) pre.setAttribute("data-language", lang);
    const codeEl = make(doc, "code", undefined, block.code);
    pre.appendChild(codeEl);
    scroller.appendChild(pre);
    ctx.codeBlocksPlain += 1;
  }
  figure.appendChild(scroller);
  return figure;
}

function mathFallback(doc: Document, tex: string, ctx: RenderContext): HTMLElement {
  const wrap = make(doc, "span", "ce-math-fallback");
  wrap.appendChild(make(doc, "span", "ce-sr-only", ctx.labels.mathFallback));
  wrap.appendChild(make(doc, "code", undefined, tex));
  return wrap;
}

function renderMathInline(
  doc: Document,
  tex: string,
  fallback: boolean,
  ctx: RenderContext,
): HTMLElement {
  const span = make(doc, "span", "ce-math ce-math-inline");
  if (fallback) {
    span.classList.add("is-fallback");
    span.appendChild(mathFallback(doc, tex, ctx));
    return span;
  }
  const result = renderMathToHtml(tex, false);
  if (!result.ok) {
    ctx.issues.warn(
      "math-render-failed",
      "A formula could not be rendered; its LaTeX source was preserved.",
      result.error,
    );
    span.classList.add("is-fallback");
    span.appendChild(mathFallback(doc, tex, ctx));
    return span;
  }
  span.innerHTML = result.html;
  ctx.mathRendered += 1;
  return span;
}

function renderMathBlock(
  doc: Document,
  tex: string,
  fallback: boolean,
  ctx: RenderContext,
): HTMLElement {
  const wrap = make(doc, "div", "ce-math ce-math-display");
  if (fallback) {
    wrap.classList.add("is-fallback");
    const fb = mathFallback(doc, tex, ctx);
    fb.classList.add("ce-math-fallback--block");
    wrap.appendChild(fb);
    return wrap;
  }
  const result = renderMathToHtml(tex, true);
  if (!result.ok) {
    ctx.issues.warn(
      "math-render-failed",
      "A formula could not be rendered; its LaTeX source was preserved.",
      result.error,
    );
    wrap.classList.add("is-fallback");
    const fb = mathFallback(doc, tex, ctx);
    fb.classList.add("ce-math-fallback--block");
    wrap.appendChild(fb);
    return wrap;
  }
  wrap.innerHTML = result.html;
  ctx.mathRendered += 1;
  return wrap;
}

function renderTable(
  doc: Document,
  block: TableBlock,
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): HTMLElement {
  const wrap = make(doc, "div", "ce-table-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", ctx.labels.tableLabel);
  const table = make(doc, "table", "ce-table");

  let headRowCount = 0;
  while (headRowCount < block.rows.length && block.rows[headRowCount].header) headRowCount += 1;

  const buildRow = (row: TableBlock["rows"][number]): HTMLTableRowElement => {
    const tr = doc.createElement("tr");
    row.cells.forEach((cell) => {
      tr.appendChild(renderTableCell(doc, cell, ctx, mermaidTasks));
    });
    return tr;
  };

  if (headRowCount > 0) {
    const thead = doc.createElement("thead");
    for (const row of block.rows.slice(0, headRowCount)) thead.appendChild(buildRow(row));
    table.appendChild(thead);
  }
  if (headRowCount < block.rows.length) {
    const tbody = doc.createElement("tbody");
    for (const row of block.rows.slice(headRowCount)) tbody.appendChild(buildRow(row));
    table.appendChild(tbody);
  }
  wrap.appendChild(table);
  return wrap;
}

function renderTableCell(
  doc: Document,
  cell: TableCell,
  ctx: RenderContext,
  mermaidTasks: MermaidTask[],
): HTMLTableCellElement {
  const inHead = cell.header;
  const el = doc.createElement(inHead ? "th" : "td");
  if (cell.colspan && cell.colspan > 1) el.colSpan = cell.colspan;
  if (cell.rowspan && cell.rowspan > 1) el.rowSpan = cell.rowspan;
  if (inHead) el.scope = "col";
  const align = cell.align;
  if (align) el.classList.add(`ce-align-${align}`);
  el.appendChild(renderBlocks(doc, cell.blocks, ctx, mermaidTasks));
  return el;
}
