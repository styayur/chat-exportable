import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import {
  buildOfflineHtml,
  EXPORT_FORMAT,
  APP_VERSION,
} from "../../src/export/exportHtml";
import {
  buildJsonFile,
  buildMarkdownFile,
  buildHtmlFile,
} from "../../src/export/files";
import { createFakeHighlighter, fakeMermaidRenderer, fixture } from "../helpers";

async function exportFixture(
  html: string,
  locale: "zh" | "en" = "en",
  text = "",
) {
  const { conversation } = buildConversation({ html, text });
  return buildOfflineHtml(conversation, {
    locale,
    exportedAt: "2026-12-21T00:00:00.000Z",
    highlighter: createFakeHighlighter(),
    mermaidRenderer: fakeMermaidRenderer,
  });
}

describe("self-contained offline HTML export", () => {
  it("produces a standalone HTML document with inline CSS and CSP", async () => {
    const result = await exportFixture(fixture("chatgpt-mixed.html"), "en");
    expect(result.filename).toMatch(/\.html$/);
    expect(result.html.startsWith("<!doctype html>")).toBe(true);
    expect(result.html).toContain(`content="${EXPORT_FORMAT}"`);
    expect(result.html).toContain(`chat-exportable ${APP_VERSION}`);
    expect(result.html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`,
    );
    expect(result.html).toContain("<style>");
    expect(result.html).toContain(".ce-doc");
    expect(result.html).toContain("katex");
    expect(result.html).toContain('<meta name="referrer" content="no-referrer">');
    expect(result.html).not.toContain("<link");
    expect(result.html).not.toContain("@import");
  });

  it("contains zero scripts, event handlers, forms, embedded frames or active UI", async () => {
    const result = await exportFixture(fixture("malicious-html.html"), "zh");
    const doc = new DOMParser().parseFromString(result.html, "text/html");
    expect(doc.querySelectorAll("script")).toHaveLength(0);
    expect(doc.querySelectorAll("iframe, object, embed, form, input, button, svg[onload]")).toHaveLength(0);
    expect(doc.querySelectorAll("[data-ce-action], [data-ce-image-load]")).toHaveLength(0);
    for (const el of [...doc.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        expect(attr.name.toLowerCase().startsWith("on")).toBe(false);
        if (attr.name === "href") {
          expect(/^(?:https?:|mailto:|#)/i.test(attr.value)).toBe(true);
        }
      }
    }
    expect(result.html).not.toContain("__pwned");
    expect(result.html).not.toContain("__clobbered");
    for (const el of [...doc.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        expect(attr.value).not.toMatch(/(?:javascript|vbscript):/i);
      }
    }
  });

  it("does not embed remote resources and embeds raster data images", async () => {
    const result = await exportFixture("", "zh", fixture("markdown-transport.md"));
    const doc = new DOMParser().parseFromString(result.html, "text/html");
    const images = [...doc.querySelectorAll("img")];
    expect(images.length).toBeGreaterThanOrEqual(1);
    for (const img of images) {
      expect(img.getAttribute("src")).toMatch(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i);
    }
    const external = doc.querySelector(".ce-image--external");
    expect(external).toBeTruthy();
    expect(external?.querySelector("img")).toBeNull();
    expect(external?.textContent).toContain("example.com/image.png");
    // external remote image URL appears only as visible text metadata, never as a resource attribute
    expect(result.html).not.toContain('src="https://');
    expect(result.html).not.toContain('src="http://');
    expect(result.html).not.toMatch(/url\(\s*['"]?https?:/i);
  });

  it("preserves math, highlighted code, mermaid svg, tables and roles offline", async () => {
    const result = await exportFixture(fixture("chatgpt-mixed.html"), "en");
    const doc = new DOMParser().parseFromString(result.html, "text/html");
    expect(doc.querySelectorAll(".ce-message")).toHaveLength(3);
    expect(doc.querySelector(".ce-message-role")?.textContent).toBe("User");
    expect(doc.querySelector(".katex")).toBeTruthy();
    expect(doc.querySelector(".ce-math-display")).toBeTruthy();
    expect(doc.querySelector("pre.shiki code")).toBeTruthy();
    expect(doc.querySelector("figure.ce-mermaid svg")).toBeTruthy();
    expect(doc.querySelector("figure.ce-mermaid script")).toBeNull();
    expect(doc.querySelector("table.ce-table td[rowspan='2']")).toBeTruthy();
    expect(doc.querySelector(".ce-attachment-missing")?.textContent).toContain("report.pdf");
    expect(result.timings.mermaidRendered).toBe(1);
  });

  it("omits KaTeX CSS when there is no math", async () => {
    const result = await exportFixture("<p>Just plain text, no formulas.</p>", "en");
    expect(result.html).not.toContain("@font-face");
    expect(result.html).not.toContain("KaTeX_");
    expect(result.html).toContain(".ce-doc");
  });

  it("truncates huge embedded SVG output via sanitizer size limit", async () => {
    const { conversation } = buildConversation({
      html: "<pre><code class=\"language-mermaid\">flowchart TD\nA-->B</code></pre>",
      text: "",
    });
    const hugeSvg = `<svg xmlns="http://www.w3.org/2000/svg">${"<rect width='1' height='1'/>".repeat(80000)}</svg>`;
    const result = await buildOfflineHtml(conversation, {
      locale: "en",
      highlighter: createFakeHighlighter(),
      mermaidRenderer: async () => ({ ok: true, svg: hugeSvg }),
    });
    expect(result.html).toContain("ce-mermaid-fallback");
    expect(result.timings.mermaidFailed).toBe(1);
  });

  it("is locale-aware for Chinese and English chrome", async () => {
    const zh = await exportFixture("<p>内容</p>", "zh");
    expect(zh.html).toContain('lang="zh-CN"');
    expect(zh.html).toContain("离线文档");
    expect(zh.html).toContain("由 chat-exportable 在本地生成的自包含离线文档");
    const en = await exportFixture("<p>content</p>", "en");
    expect(en.html).toContain("Offline document");
    expect(en.html).toContain("no scripts, makes no network requests");
  });
});

describe("export file wrappers", () => {
  it("builds Markdown, JSON and HTML download payloads", async () => {
    const { conversation } = buildConversation({
      html: fixture("chatgpt-mixed.html"),
      text: "",
    });
    const md = buildMarkdownFile(conversation, "zh");
    expect(md.filename).toMatch(/\.md$/);
    expect(md.mime).toBe("text/markdown");
    expect(md.content).toContain("**用户**");
    const json = buildJsonFile(conversation);
    expect(json.filename).toMatch(/\.json$/);
    expect(json.mime).toBe("application/json");
    expect(JSON.parse(json.content).format).toBe("chat-exportable/conversation");
    const { file: htmlFile } = await buildHtmlFile(conversation, "en", {
      highlighter: createFakeHighlighter(),
      mermaidRenderer: fakeMermaidRenderer,
    });
    expect(htmlFile.filename).toMatch(/\.html$/);
    expect(htmlFile.mime).toBe("text/html");
    expect(htmlFile.content).toContain(EXPORT_FORMAT);
  });
});
