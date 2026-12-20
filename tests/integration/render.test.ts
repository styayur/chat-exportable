import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { renderConversationInto } from "../../src/render/renderConversation";
import { createFakeHighlighter, fakeMermaidRenderer, fixture } from "../helpers";

async function renderFixture(
  html: string,
  options: Partial<Parameters<typeof renderConversationInto>[2]> = {},
  text = "",
) {
  const { conversation } = buildConversation({ html, text });
  const container = document.createElement("article");
  document.body.appendChild(container);
  const result = await renderConversationInto(container, conversation, {
    mode: "app",
    locale: "zh",
    highlighter: createFakeHighlighter(),
    mermaidRenderer: fakeMermaidRenderer,
    ...options,
  });
  return { container, result, conversation };
}

describe("renderConversationInto", () => {
  it("renders structured multi-turn conversation into DOM", async () => {
    const { container, result, conversation } = await renderFixture(fixture("chatgpt-mixed.html"));
    const messages = container.querySelectorAll("section.ce-message");
    expect(messages).toHaveLength(3);
    expect(container.querySelector(".ce-message--user")).toBeTruthy();
    expect(container.querySelectorAll(".ce-message--assistant")).toHaveLength(2);
    expect(container.querySelector("h2.ce-heading")?.id).toBe("ce-h-1");
    expect(container.querySelector<HTMLElement>("h3.ce-heading")?.dataset.ceHeading).toBe("2");
    expect(container.querySelector("blockquote.ce-quote")).toBeTruthy();
    expect(container.querySelector("ol.ce-list")?.getAttribute("start")).toBeNull();
    expect(container.querySelectorAll(".ce-task-item")).toHaveLength(2);
    expect(container.querySelector(".ce-task-mark.is-checked")).toBeTruthy();
    const table = container.querySelector("table.ce-table");
    expect(table?.querySelectorAll("thead th")).toHaveLength(3);
    expect(table?.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(table?.querySelector("td[rowspan='2']")).toBeTruthy();
    expect(table?.querySelector("th.ce-align-right")).toBeTruthy();
    expect(result.timings.codeBlocksHighlighted).toBe(1);
    expect(result.timings.mathRendered).toBe(2);
    expect(conversation.diagnostics.some((d) => d.code === "math-annotation-missing")).toBe(true);
    expect(result.timings.mermaidRendered).toBe(1);
    expect(result.timings.mermaidFailed).toBe(0);
    expect(result.timings.renderMs).toBeGreaterThanOrEqual(0);
  });

  it("renders KaTeX output for math and preserves source on failure", async () => {
    const { container, result } = await renderFixture(
      "",
      {},
      "Bad math: $\\frac{1}{$ and good $x^2$.",
    );
    expect(container.querySelectorAll(".katex").length).toBeGreaterThan(0);
    const fallback = container.querySelector(".ce-math-fallback");
    expect(fallback?.textContent).toContain("\\frac{1}{");
    expect(result.issues.list().some((i) => i.code === "math-render-failed")).toBe(true);
    expect(result.timings.mathRendered).toBe(1);
  });

  it("sanitizes Mermaid SVG output and emits fallback on failure", async () => {
    const ok = await renderFixture("<pre><code class=\"language-mermaid\">flowchart TD\nA-->B</code></pre>");
    const figure = ok.container.querySelector("figure.ce-mermaid");
    expect(figure?.getAttribute("data-ce-mermaid-state")).toBe("ready");
    expect(figure?.querySelector("svg")).toBeTruthy();
    expect(ok.container.innerHTML).not.toContain("__mermaidPwned");
    expect(ok.container.querySelector("script")).toBeNull();

    const bad = await renderFixture(
      "<pre><code class=\"language-mermaid\">INVALID_MERMAID</code></pre>",
    );
    const failed = bad.container.querySelector("figure.ce-mermaid");
    expect(failed?.getAttribute("data-ce-mermaid-state")).toBe("error");
    expect(failed?.textContent).toContain("INVALID_MERMAID");
    expect(bad.result.issues.list().some((i) => i.code === "mermaid-render-failed")).toBe(true);
  });

  it("never loads remote images directly; offers explicit load button in app mode only", async () => {
    const { container } = await renderFixture(fixture("chatgpt-mixed.html"));
    const external = container.querySelector(".ce-image--external");
    expect(external).toBeTruthy();
    expect(external?.querySelector("img")).toBeNull();
    expect(external?.getAttribute("data-ce-src")).toBe("https://example.com/plot.png");
    const button = external?.querySelector("button[data-ce-image-load]");
    expect(button?.textContent).toContain("加载图片");
    const dataImage = container.querySelector(".ce-image--data img");
    expect(dataImage?.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    const blocked = container.querySelector(".ce-image--blocked");
    expect(blocked?.querySelector("img")).toBeNull();
    expect(blocked?.textContent).toContain("坏图");

    const exported = await renderFixture(fixture("chatgpt-mixed.html"), { mode: "export" });
    expect(exported.container.querySelector("button")).toBeNull();
    expect(exported.container.querySelector(".ce-image--external")?.getAttribute("data-ce-src")).toBeNull();
    expect(exported.container.querySelector(".ce-image--external .ce-media-button")).toBeNull();
  });

  it("marks unavailable attachments without fabricating content or links", async () => {
    const { container } = await renderFixture(fixture("chatgpt-mixed.html"));
    const missing = container.querySelector(".ce-attachment-missing");
    expect(missing?.textContent).toContain("report.pdf");
    expect(missing?.querySelector("a")).toBeNull();
    expect(container.querySelectorAll("a.ce-attachment-link")).toHaveLength(0);
  });

  it("adds external link security attributes and strips dangerous protocols", async () => {
    const { container } = await renderFixture(
      '<p><a href="https://example.com/a">safe</a> <a href="javascript:alert(1)">danger</a></p>',
    );
    const anchors = [...container.querySelectorAll("a")];
    expect(anchors).toHaveLength(1);
    const anchor = anchors[0];
    expect(anchor.getAttribute("href")).toBe("https://example.com/a");
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(anchor.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(container.textContent).toContain("danger");
    expect(container.innerHTML).not.toMatch(/javascript:/i);
  });

  it("renders app-only copy and collapse controls with aria state", async () => {
    const { container } = await renderFixture(fixture("chatgpt-mixed.html"));
    const copy = container.querySelector('[data-ce-action="copy-message"]');
    const toggle = container.querySelector('[data-ce-action="toggle-collapse"]');
    expect(copy?.textContent).toBe("复制");
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(toggle?.getAttribute("aria-controls")).toBe("ce-msg-body-1");
    expect(container.querySelectorAll(".ce-msg-action")).toHaveLength(6);
  });

  it("renders text-only label when highlight disabled or unknown lang", async () => {
    const plain = await renderFixture(
      "<pre><code class=\"language-unknownlang\">const x = 1;</code></pre>",
      { highlighter: createFakeHighlighter() },
    );
    const langLess = plain.container.querySelector(".ce-code-plain");
    expect(langLess?.textContent).toBe("const x = 1;");
    expect(plain.result.timings.codeBlocksPlain).toBe(1);
    expect(plain.result.timings.codeBlocksHighlighted).toBe(0);

    const noHighlight = await renderFixture(
      "<pre><code class=\"language-typescript\">const x = 1;</code></pre>",
      { highlight: false },
    );
    expect(noHighlight.container.querySelector(".ce-code-plain")?.textContent).toBe("const x = 1;");
  });

  it("renders task lists with accessible marks and ordered list start", async () => {
    const { container } = await renderFixture(
      '<ol start="3"><li>third</li></ol><ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> todo</li></ul>',
      { mode: "export" },
    );
    expect(container.querySelector("ol")?.getAttribute("start")).toBe("3");
    const marks = [...container.querySelectorAll(".ce-task-mark")];
    expect(marks).toHaveLength(2);
    expect(marks[0].getAttribute("aria-label")).toBe("已完成");
    expect(marks[1].getAttribute("aria-label")).toBe("未完成");
  });
});
