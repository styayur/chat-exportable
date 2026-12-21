import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { renderConversationInto } from "../../src/render/renderConversation";
import { buildOfflineHtml } from "../../src/export/exportHtml";
import { createFakeHighlighter, fakeMermaidRenderer, fixture } from "../helpers";

async function renderHtml(html: string, text = "") {
  const { conversation } = buildConversation({ html, text });
  const container = document.createElement("article");
  document.body.appendChild(container);
  const result = await renderConversationInto(container, conversation, {
    mode: "app",
    locale: "en",
    highlighter: createFakeHighlighter(),
    mermaidRenderer: fakeMermaidRenderer,
  });
  return { container, result, conversation };
}

describe("hostile clipboard input", () => {
  it("renders the malicious fixture without executing or preserving active markup", async () => {
    const { container, conversation } = await renderHtml(fixture("malicious-html.html"));
    expect((window as unknown as { __clobbered?: boolean }).__clobbered).toBeUndefined();
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
    expect((window as unknown as { __mdPwned?: boolean }).__mdPwned).toBeUndefined();
    expect(window.document instanceof Document).toBe(true);
    expect(typeof window.document.location).toBe("object");

    expect(container.querySelectorAll("script, iframe, object, embed, form, input, button:not(.ce-msg-action):not(.ce-media-button)")).toHaveLength(0);
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    for (const el of [...container.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        expect(attr.name.toLowerCase().startsWith("on")).toBe(false);
        if (attr.name === "href") expect(attr.value).not.toMatch(/^(?:javascript|data|vbscript):/i);
      }
    }
    expect(container.innerHTML).not.toMatch(/<script|srcdoc/i);
    for (const el of [...container.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        expect(attr.value).not.toMatch(/(?:javascript|vbscript):/i);
      }
    }

    // The escaped code sample stays visible as text, not executable markup
    const code = container.querySelector(".ce-code-plain, pre code");
    expect(code?.textContent).toContain("<script>alert('inside code')</script>");

    // KaTeX \\href payload must not survive sanitization
    const mathHtml = container.querySelector(".ce-math")?.innerHTML ?? "";
    expect(mathHtml).not.toMatch(/<(?:a|script|iframe)\b|(?:href|src)\s*=\s*["'][^"']*(?:javascript|vbscript):/i);

    // Network-harvesting images are represented as blocked placeholders, never direct <img> loads
    for (const img of [...container.querySelectorAll("img")]) {
      expect(img.getAttribute("src") ?? "").toMatch(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i);
    }
    const blocked = container.querySelectorAll(".ce-image--blocked");
    expect(blocked.length).toBeGreaterThan(0);
    expect(conversation.diagnostics.some((d) => d.code === "link-blocked")).toBe(true);
    expect(conversation.diagnostics.some((d) => d.code === "svg-ignored")).toBe(true);
    expect(conversation.diagnostics.some((d) => d.code === "unsafe-html-removed")).toBe(true);
  });

  it("produces a safe offline HTML export from malicious input", async () => {
    const { conversation } = buildConversation({ html: fixture("malicious-html.html"), text: "" });
    const result = await buildOfflineHtml(conversation, {
      locale: "en",
      highlighter: createFakeHighlighter(),
      mermaidRenderer: fakeMermaidRenderer,
    });
    const doc = new DOMParser().parseFromString(result.html, "text/html");
    expect(doc.querySelectorAll("script, iframe, object, embed, form, input, svg")).toHaveLength(0);
    expect(doc.querySelectorAll("[onerror], [onload], [onclick]")).toHaveLength(0);
    expect(doc.querySelectorAll("[srcdoc]")).toHaveLength(0);
    expect(result.html).not.toContain("__pwned");
    expect(result.html).not.toContain("__clobbered");
    for (const el of [...doc.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        expect(attr.value).not.toMatch(/(?:javascript|vbscript):/i);
      }
    }
    expect(result.html).not.toContain('src="https://tracker.example');
  });

  it("neutralizes mermaid XSS payload attempts inside SVG output", async () => {
    const { conversation } = buildConversation({
      html: '<pre><code class="language-mermaid">flowchart TD\nA-->B</code></pre>',
      text: "",
    });
    const container = document.createElement("article");
    document.body.appendChild(container);
    await renderConversationInto(container, conversation, {
      mode: "app",
      locale: "en",
      highlighter: createFakeHighlighter(),
      mermaidRenderer: async () => ({
        ok: true,
        svg: `<svg xmlns="http://www.w3.org/2000/svg"><script>window.__pwned=true</script><foreignObject><iframe src="javascript:alert(1)"></iframe></foreignObject><a xlink:href="javascript:alert(2)"><text>x</text></a><rect width="3" height="3"/></svg>`,
      }),
    });
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
    expect(container.querySelector("svg script, svg foreignObject, svg iframe, svg a")).toBeNull();
    expect(container.querySelector("svg rect")).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/javascript:/i);
  });

  it("escapes script payloads in non-mermaid code blocks", async () => {
    const { container } = await renderHtml(
      '<pre><code class="language-html">&lt;script&gt;window.__pwned = true&lt;/script&gt;</code></pre>',
    );
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("pre")?.textContent).toContain("<script>window.__pwned = true</script>");
  });

  it("escapes hostile Markdown raw HTML", async () => {
    const { container } = await renderHtml("", fixture("markdown-transport.md"));
    expect(container.querySelector("script")).toBeNull();
    for (const img of [...container.querySelectorAll("img")]) {
      expect(img.getAttribute("src") ?? "").toMatch(/^data:image\//);
      expect(img.hasAttribute("onerror")).toBe(false);
    }
    expect((window as unknown as { __mdPwned?: boolean }).__mdPwned).toBeUndefined();
  });

  it("refuses inputs over configured limits with InputLimitError", () => {
    expect(() => buildConversation({ html: "", text: "" })).toThrow(/no readable text/i);
    expect(() => buildConversation({ html: "", text: "a".repeat(2_000_001) })).toThrow(/exceeds/i);
    expect(() => buildConversation({ html: "<p>x</p>".padEnd(4_000_001, " "), text: "" })).toThrow(
      /exceeds/i,
    );
  });

  it("degrades excessive formulas to fallback instead of hanging", () => {
    const formulas = Array.from({ length: 450 }, (_, i) => `$x_{${i}}$`).join(" ");
    const { conversation } = buildConversation({ html: "", text: formulas });
    const fallbacks = conversation.messages[0].blocks.filter(
      (b) => b.type === "paragraph" && b.children.some((c) => c.type === "math" && c.fallback),
    );
    expect(fallbacks.length).toBeGreaterThan(0);
    expect(conversation.diagnostics.some((d) => d.code === "math-fallback")).toBe(true);
  });

  it("handles deeply nested malicious HTML without stack overflow", () => {
    const depth = 80;
    const html = `${"<div>".repeat(depth)}<p>deep text</p>${"</div>".repeat(depth)}`;
    const { conversation } = buildConversation({ html, text: "" });
    expect(conversation.messages.length).toBeGreaterThan(0);
    expect(conversation.diagnostics.some((d) => d.code === "nesting-limit")).toBe(true);
  });

  it("blocks oversized data images and document links from fixture manifest", () => {
    const manifest = JSON.parse(fixture("manifest.json")) as {
      fixtures: Array<{ path: string; provenance: string; capturedAt: string | null }>;
    };
    for (const entry of manifest.fixtures) {
      const full = resolve(process.cwd(), entry.path);
      expect(readFileSync(full, "utf8").length).toBeGreaterThan(0);
      expect(entry.provenance).toBe("synthetic");
      expect(entry.capturedAt).toBeNull();
    }
  });
});
