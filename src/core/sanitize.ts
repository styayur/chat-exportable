import createDOMPurify from "dompurify";
import { LIMITS, InputLimitError } from "./limits";
import { readGeometry } from "./geometry";
import type { ImageKind } from "./types";

type Purifier = ReturnType<typeof createDOMPurify>;

let purifier: Purifier | null = null;

function sanitizeSvgCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import[^;]*(?:;|$)/gi, "")
    .replace(/url\s*\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _quote: string, target: string) => {
      const value = target.trim();
      if (value.startsWith("#") || value.startsWith("data:")) return match;
      return "none";
    })
    .replace(/expression\s*\(/gi, "(")
    .replace(/javascript\s*:/gi, "")
    .replace(/behavior\s*:/gi, "");
}

function getPurifier(): Purifier {
  if (purifier) return purifier;
  const win = globalThis.window as unknown as Window | undefined;
  if (!win) throw new Error("HTML sanitization requires a DOM window");
  const candidate = createDOMPurify as unknown;
  if (typeof candidate === "function" && !("sanitize" in (candidate as object))) {
    purifier = (candidate as (window: Window) => Purifier)(win);
  } else {
    purifier = candidate as Purifier;
  }
  purifier.addHook("afterSanitizeElements", (node) => {
    if (node.nodeName === "STYLE") {
      node.textContent = sanitizeSvgCss(node.textContent ?? "");
    }
  });
  purifier.addHook("afterSanitizeAttributes", (node) => {
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (!element.closest || !element.closest("svg")) return;
    for (const name of [...element.attributes].map((attr) => attr.name)) {
      const lower = name.toLowerCase();
      const value = element.getAttribute(name) ?? "";
      if (lower === "href" || lower === "xlink:href") {
        if (!value.trim().startsWith("#")) element.removeAttribute(name);
      } else if (lower === "style") {
        if (unsafeCssValue(value)) element.removeAttribute("style");
      } else if (/^on/i.test(lower)) {
        element.removeAttribute(name);
      }
    }
  });
  return purifier;
}

function unsafeCssValue(value: string): boolean {
  const compact = value.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
  if (
    /expression\s*\(|javascript\s*:|vbscript\s*:|@import|behavior\s*:|-moz-binding/i.test(compact)
  ) {
    return true;
  }
  const urlPattern = /url\s*\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  for (const match of compact.matchAll(urlPattern)) {
    const target = (match[2] ?? "").trim();
    if (!target.startsWith("#")) return true;
  }
  return false;
}

const MATH_ALLOWED_TAGS = [
  "span",
  "math",
  "semantics",
  "annotation",
  "mrow",
  "mi",
  "mo",
  "mn",
  "ms",
  "mtext",
  "mspace",
  "msup",
  "msub",
  "msubsup",
  "mfrac",
  "msqrt",
  "mroot",
  "mover",
  "munder",
  "munderover",
  "mtable",
  "mtr",
  "mtd",
  "mstyle",
  "mpadded",
  "mphantom",
  "menclose",
  "mmultiscripts",
  "mprescripts",
  "none",
  "svg",
  "path",
  "line",
  "rect",
  "g",
  "defs",
  "title",
];

const MATH_ALLOWED_ATTR = [
  "class",
  "style",
  "aria-hidden",
  "aria-label",
  "role",
  "focusable",
  "xmlns",
  "encoding",
  "display",
  "mathvariant",
  "stretchy",
  "fence",
  "separator",
  "lspace",
  "rspace",
  "minsize",
  "maxsize",
  "accent",
  "accentunder",
  "columnalign",
  "rowspacing",
  "columnspacing",
  "rowalign",
  "linethickness",
  "width",
  "height",
  "depth",
  "viewBox",
  "preserveAspectRatio",
  "d",
  "fill",
  "stroke",
  "stroke-width",
  "x1",
  "y1",
  "x2",
  "y2",
  "x",
  "y",
  "transform",
  "aria-hidden",
  "aria-level",
  "aria-posinset",
  "aria-setsize",
];

export function sanitizeMathHtml(html: string): string {
  return getPurifier().sanitize(html, {
    ALLOWED_TAGS: MATH_ALLOWED_TAGS,
    ALLOWED_ATTR: MATH_ALLOWED_ATTR,
    ALLOW_ARIA_ATTR: true,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["a", "img", "foreignObject", "script", "iframe", "object", "embed", "use"],
    FORBID_ATTR: ["href", "xlink:href", "srcdoc", "formaction"],
    KEEP_CONTENT: true,
    RETURN_TRUSTED_TYPE: false,
  });
}

export function sanitizeHighlightHtml(html: string): string {
  return getPurifier().sanitize(html, {
    ALLOWED_TAGS: ["pre", "code", "span"],
    ALLOWED_ATTR: ["class", "style", "data-language"],
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: true,
    RETURN_TRUSTED_TYPE: false,
  });
}

export function sanitizeMermaidSvg(svg: string): string {
  return getPurifier().sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [
      "script",
      "foreignObject",
      "a",
      "image",
      "iframe",
      "object",
      "embed",
      "animate",
      "animateMotion",
      "animateTransform",
      "set",
      "use",
      "feImage",
    ],
    FORBID_ATTR: ["href", "xlink:href", "src", "onbegin", "onend", "onrepeat"],
    ADD_ATTR: [
      "xmlns",
      "xmlns:xlink",
      "dominant-baseline",
      "text-anchor",
      "marker-end",
      "marker-start",
    ],
    RETURN_TRUSTED_TYPE: false,
  });
}

export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  if ([...trimmed].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (!schemeMatch) {
    if (trimmed.startsWith("#")) {
      return /^#[A-Za-z0-9_\-.%:]+$/.test(trimmed) ? trimmed : null;
    }
    return null;
  }
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme !== "http" && scheme !== "https" && scheme !== "mailto") return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "mailto:") return url.href;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

export function classifyImageSrc(raw: string): { kind: ImageKind; src: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "blocked", src: "" };
  if (/^data:/i.test(trimmed)) {
    const isRaster = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i.test(
      trimmed,
    );
    if (isRaster && trimmed.length <= LIMITS.maxDataImageChars) {
      return { kind: "data", src: trimmed.replace(/\s+/g, "") };
    }
    return { kind: "blocked", src: "" };
  }
  const safe = sanitizeHref(trimmed);
  if (safe && /^https?:\/\//i.test(safe)) return { kind: "remote", src: safe };
  return { kind: "blocked", src: "" };
}

export interface AttachmentClassification {
  isAttachment: boolean;
  available: boolean;
  href?: string;
  name: string;
}

export function classifyAttachment(rawHref: string, label: string): AttachmentClassification {
  const trimmed = rawHref.trim();
  const cleanLabel = label.replace(/\s+/g, " ").trim();
  if (/^sandbox:/i.test(trimmed) || /^file:/i.test(trimmed)) {
    const name = cleanLabel || trimmed.split(/[\\/]/).pop() || "attachment";
    return { isAttachment: true, available: false, name };
  }
  const safe = sanitizeHref(trimmed);
  if (!safe) return { isAttachment: false, available: false, name: cleanLabel };
  try {
    const url = new URL(safe);
    const host = url.hostname.toLowerCase();
    const isOpenAiFile =
      host === "files.oaiusercontent.com" ||
      host.endsWith(".oaiusercontent.com") ||
      (host === "chatgpt.com" && url.pathname.startsWith("/backend-api/"));
    if (isOpenAiFile) {
      const name = cleanLabel || decodeURIComponent(url.pathname.split("/").pop() || "") || "file";
      return { isAttachment: true, available: true, href: safe, name };
    }
  } catch {
    return { isAttachment: false, available: false, name: cleanLabel };
  }
  return { isAttachment: false, available: false, name: cleanLabel };
}

const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  python3: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  yml: "yaml",
  md: "markdown",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  cs: "csharp",
  csharp: "csharp",
  rs: "rust",
  golang: "go",
  rb: "ruby",
  kt: "kotlin",
  kts: "kotlin",
  ps1: "powershell",
  pwsh: "powershell",
  tex: "latex",
  plaintext: "text",
  plain: "text",
  txt: "text",
  text: "text",
  jsonc: "json",
  json5: "json",
  html5: "html",
  xhtml: "html",
  svg: "xml",
  vue: "vue",
  svelte: "svelte",
};

export function normalizeLang(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^language-/, "")
    .replace(/^lang-/, "")
    .replace(/^highlight-source-/, "");
  if (!cleaned || !/^[a-z0-9_+#.-]{1,32}$/.test(cleaned)) return undefined;
  const mapped = Object.hasOwn(LANGUAGE_ALIASES, cleaned) ? LANGUAGE_ALIASES[cleaned] : cleaned;
  if (mapped === "text" || mapped === "plaintext") return undefined;
  return mapped;
}

export function stripControlChars(value: string): string {
  return value.replace(/\p{Cc}/gu, (c) =>
    c === "\t" || c === "\n" || c === "\r" || c.charCodeAt(0) > 127 ? c : "",
  );
}

export function normalizeWhitespace(value: string): string {
  return value.replace(/[\t\n\r\f\v\u00a0 ]+/g, " ");
}

export function stripZeroWidth(value: string): string {
  return value.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");
}

// The detached tree is used only by evidence extractors. Never mount its nodes.
const rejectedDiagrams = new WeakSet<Node>();
export function rejectedDiagram(el: Element) {
  return rejectedDiagrams.has(el);
}
const removedUnsafe = new WeakSet<Document>();
const removedTargets = new WeakMap<Node, string>();
export function hadUnsafeInput(doc: Document) {
  return removedUnsafe.has(doc);
}
export function removedTarget(el: Element) {
  return removedTargets.get(el);
}
export function sanitizedInputDocument(html: string): Document {
  const cleaner = getPurifier();
  const depths = new WeakMap<Node, number>();
  cleaner.addHook("beforeSanitizeElements", (node) => {
    if (node.nodeType !== 1) return;
    const depth = node.parentNode ? (depths.get(node.parentNode) ?? 0) + 1 : 0;
    if (depth > LIMITS.maxDomDepth)
      throw new InputLimitError("nesting-limit", "HTML nesting limit");
    depths.set(node, depth);
    // Sanitization must never promote a rejected source into a trusted drawing.
    const element = node as Element;
    if (element.localName === "svg" && !readGeometry(element)) rejectedDiagrams.add(node);
  });
  try {
    const root = cleaner.sanitize(html, {
      RETURN_DOM: true,
      ADD_TAGS: ["annotation", "mjx-container", "user-query", "model-response"],
      ADD_ATTR: [
        "encoding",
        "inert",
        "download",
        "step",
        "min",
        "max",
        "open",
        "checked",
        "selected",
        "required",
        "readonly",
      ],
      FORBID_TAGS: ["style", "template", "noscript", "link", "base"],
      FORBID_ATTR: ["srcset", "srcdoc", "formaction", "action"],
    });
    if (!root) throw Error("Cannot sanitize HTML");
    const doc = root.ownerDocument;
    for (const entry of cleaner.removed) {
      if ("element" in entry) {
        if (
          /^(script|iframe|object|embed|applet|frame|frameset|template|noscript)$/i.test(
            entry.element.nodeName,
          )
        )
          removedUnsafe.add(doc);
      } else if (entry.attribute && /^(href|src)$/i.test(entry.attribute.name)) {
        // Only the adapter's URL classifiers see removed target strings.
        removedTargets.set(entry.from, entry.attribute.value);
      }
    }
    return doc;
  } finally {
    cleaner.removeHook("beforeSanitizeElements");
    cleaner.removed.length = 0;
  }
}
