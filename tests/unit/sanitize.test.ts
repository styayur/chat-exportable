import { describe, expect, it } from "vitest";
import {
  classifyAttachment,
  classifyImageSrc,
  normalizeLang,
  sanitizeHighlightHtml,
  sanitizeHref,
  sanitizeMathHtml,
  sanitizeMermaidSvg,
  stripControlChars,
  stripZeroWidth,
} from "../../src/core/sanitize";

describe("sanitizeHref", () => {
  it("allows http, https, mailto and safe fragments", () => {
    expect(sanitizeHref("https://example.com/a?b=1#c")).toBe("https://example.com/a?b=1#c");
    expect(sanitizeHref("  http://example.com/ ")).toBe("http://example.com/");
    expect(sanitizeHref("mailto:user@example.com")).toBe("mailto:user@example.com");
    expect(sanitizeHref("#ce-h-2")).toBe("#ce-h-2");
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://example.com/uuid",
    "//evil.example/path",
    "/relative/path",
    "example.com",
    "",
    "#bad fragment",
    "#<script>",
  ])("rejects dangerous or ambiguous href %j", (href) => {
    expect(sanitizeHref(href)).toBeNull();
  });

  it("rejects control characters and overlong urls", () => {
    expect(sanitizeHref("https://example.com/\u0000x")).toBeNull();
    expect(sanitizeHref(`https://example.com/${"a".repeat(4100)}`)).toBeNull();
  });
});

describe("classifyImageSrc", () => {
  it("classifies raster data images as data", () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==";
    expect(classifyImageSrc(png)).toEqual({ kind: "data", src: png });
    expect(classifyImageSrc("data:image/jpeg;base64,/9j/4AAQ")).toEqual({
      kind: "data",
      src: "data:image/jpeg;base64,/9j/4AAQ",
    });
  });

  it("blocks svg data urls and other non-raster data urls", () => {
    const svg = `data:image/svg+xml;base64,${btoa("<svg onload=alert(1)></svg>")}`;
    expect(classifyImageSrc(svg)).toEqual({ kind: "blocked", src: "" });
    expect(classifyImageSrc("data:text/html,<script>alert(1)</script>")).toEqual({
      kind: "blocked",
      src: "",
    });
  });

  it("keeps remote http(s) images as remote placeholders", () => {
    expect(classifyImageSrc("https://example.com/a.png")).toEqual({
      kind: "remote",
      src: "https://example.com/a.png",
    });
    expect(classifyImageSrc("http://example.com/a.png")).toEqual({
      kind: "remote",
      src: "http://example.com/a.png",
    });
  });

  it("blocks javascript and relative image sources", () => {
    expect(classifyImageSrc("javascript:alert(1)").kind).toBe("blocked");
    expect(classifyImageSrc("/local.png").kind).toBe("blocked");
    expect(classifyImageSrc("").kind).toBe("blocked");
  });
});

describe("classifyAttachment", () => {
  it("marks sandbox/file links as unavailable attachments", () => {
    expect(classifyAttachment("sandbox:/mnt/data/report.pdf", "report.pdf")).toEqual({
      isAttachment: true,
      available: false,
      name: "report.pdf",
    });
    expect(classifyAttachment("file:///C:/secret.txt", "")).toMatchObject({
      isAttachment: true,
      available: false,
      name: "secret.txt",
    });
  });

  it("marks OpenAI file hosts as available links", () => {
    const result = classifyAttachment(
      "https://files.oaiusercontent.com/file-abc123?x=1",
      "notes.txt",
    );
    expect(result).toEqual({
      isAttachment: true,
      available: true,
      href: "https://files.oaiusercontent.com/file-abc123?x=1",
      name: "notes.txt",
    });
    expect(
      classifyAttachment("https://chatgpt.com/backend-api/files/file-1", "data.csv"),
    ).toMatchObject({ isAttachment: true, available: true, name: "data.csv" });
  });

  it("does not treat ordinary links as attachments", () => {
    expect(classifyAttachment("https://example.com/page", "页面")).toEqual({
      isAttachment: false,
      available: false,
      name: "页面",
    });
    expect(classifyAttachment("javascript:alert(1)", "bad")).toEqual({
      isAttachment: false,
      available: false,
      name: "bad",
    });
  });
});

describe("HTML fragment sanitizers", () => {
  it("strips scripts and event handlers from math fragments", () => {
    const dirty =
      '<span class="katex"><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">x</a><span class="mord" style="color:red" onclick="x()">y</span></span>';
    const clean = sanitizeMathHtml(dirty);
    expect(clean).not.toMatch(/script|onerror|onclick|javascript:|<img|<a /i);
    expect(clean).toContain('class="katex"');
    expect(clean).toContain("mord");
  });

  it("keeps only span/pre/code markup for highlighted code", () => {
    const dirty =
      '<pre class="shiki" data-language="ts"><code><span class="line" style="color:#111">const x = 1;</span><script>alert(1)</script><img src=x onerror=alert(1)></code></pre>';
    const clean = sanitizeHighlightHtml(dirty);
    expect(clean).not.toMatch(/script|onerror|<img/i);
    expect(clean).toContain('class="line"');
    expect(clean).toContain("const x = 1;");
  });

  it("strips scripts, foreignObject, event handlers and external refs from Mermaid SVG", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" viewBox="0 0 10 10">
      <script>alert(2)</script>
      <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(3)></body></foreignObject>
      <a xlink:href="javascript:alert(4)"><rect width="10" height="10" fill="#fff"/></a>
      <rect width="5" height="5" style="fill:url(https://evil.example/x.svg)" onclick="alert(5)"/>
      <use href="https://evil.example/sprite.svg#x"/>
      <text x="1" y="1">ok</text>
    </svg>`;
    const clean = sanitizeMermaidSvg(dirty);
    expect(clean).toContain("<svg");
    expect(clean).not.toMatch(/<script|foreignObject|onload|onerror|onclick|javascript:|evil\.example|<use|<a[\s>]/i);
    expect(clean).toContain("<rect");
    expect(clean).toContain("ok");
  });

  it("allows safe internal references and styles inside Mermaid SVG", () => {
    const clean = sanitizeMermaidSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow"><path d="M0 0L10 5L0 10z"/></marker></defs><style>.a{fill:url(#grad);}</style><rect class="a" style="fill:#abc;stroke:url(#arrow)" marker-end="url(#arrow)" width="4" height="4"/></svg>',
    );
    expect(clean).toContain('marker-end');
    expect(clean).toMatch(/<svg/i);
    expect(clean).toMatch(/<rect/i);
    expect(clean).not.toMatch(/<script/i);
  });
});

describe("text helpers", () => {
  it("normalizes language aliases and strips noise prefixes", () => {
    expect(normalizeLang("language-TypeScript")).toBe("typescript");
    expect(normalizeLang("py")).toBe("python");
    expect(normalizeLang("highlight-source-js")).toBe("javascript");
    expect(normalizeLang("plaintext")).toBeUndefined();
    expect(normalizeLang("text")).toBeUndefined();
    expect(normalizeLang("")).toBeUndefined();
    expect(normalizeLang("bad lang with spaces")).toBeUndefined();
    expect(normalizeLang("constructor")).toBe("constructor");
  });

  it("strips control characters and zero-width characters", () => {
    expect(stripControlChars("a\u0000b\u0007c\u001fd")).toBe("abcd");
    expect(stripZeroWidth("a\u200Bb\u200Dc\uFEFFd")).toBe("abcd");
  });
});
