import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { renderConversationInto } from "../../src/render/renderConversation";
import { createSearchHighlighter } from "../../src/ui/search";

describe("real highlighter and math integration", () => {
  it("highlights TypeScript, Python and Rust code through Shiki", async () => {
    const html = `<pre><code class="language-typescript">export const add = (a: number, b: number): number => a + b;</code></pre>
      <pre><code class="language-python">def step(theta, grad, lr=0.1):\n    return theta - lr * grad</code></pre>
      <pre><code class="language-rust">fn main() { println!("hi"); }</code></pre>`;
    const { conversation } = buildConversation({ html, text: "" });
    const container = document.createElement("article");
    document.body.appendChild(container);
    const result = await renderConversationInto(container, conversation, {
      mode: "app",
      locale: "en",
    });
    expect(result.timings.codeBlocksHighlighted).toBe(3);
    expect(result.timings.codeBlocksPlain).toBe(0);
    const pres = container.querySelectorAll("pre.shiki");
    expect(pres).toHaveLength(3);
    expect(pres[0].querySelectorAll("span").length).toBeGreaterThan(2);
    expect(pres[0].textContent).toBe("export const add = (a: number, b: number): number => a + b;");
    expect(pres[0].querySelector(".line > span")?.textContent).toBe("export");
    expect(container.textContent).toContain("export const add");
    expect(container.textContent).toContain("println!");
    expect(result.issues.list().some((i) => i.code.startsWith("highlight"))).toBe(false);
  });

  it("falls back to plain text for unsupported languages and keeps content", async () => {
    const { conversation } = buildConversation({
      html: '<pre><code class="language-brainfuck">++[--&gt;+&lt;]</code></pre>',
      text: "",
    });
    const container = document.createElement("article");
    document.body.appendChild(container);
    const result = await renderConversationInto(container, conversation, {
      mode: "app",
      locale: "en",
    });
    expect(result.timings.codeBlocksPlain).toBe(1);
    expect(result.timings.codeBlocksHighlighted).toBe(0);
    expect(container.querySelector(".ce-code-plain")?.textContent).toBe("++[-->+<]");
  });

  it("renders matrices and probability notation with KaTeX", async () => {
    const { conversation } = buildConversation({
      html: "",
      text: "Inline $P(A \\mid B) = \\frac{P(B \\mid A) P(A)}{P(B)}$ and display:\n\n$$\n\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}\n$$\n",
    });
    const container = document.createElement("article");
    document.body.appendChild(container);
    const result = await renderConversationInto(container, conversation, {
      mode: "app",
      locale: "en",
      highlight: false,
    });
    expect(result.timings.mathRendered).toBe(2);
    expect(container.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector(".katex-display")).toBeTruthy();
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(result.issues.list().filter((i) => i.code === "math-render-failed")).toHaveLength(0);
  });

  it("highlights search hits in rendered message content", async () => {
    const { conversation } = buildConversation({ html: fixtureHtml(), text: "" });
    const container = document.createElement("article");
    document.body.appendChild(container);
    await renderConversationInto(container, conversation, {
      mode: "app",
      locale: "en",
      highlight: false,
    });
    const search = createSearchHighlighter(container);
    search.setQuery("gradient");
    expect(search.state().total).toBeGreaterThan(0);
    expect(container.querySelectorAll("mark.ce-search-hit").length).toBe(search.state().total);
    search.clear();
    expect(container.querySelectorAll("mark.ce-search-hit")).toHaveLength(0);
  });
});

function fixtureHtml(): string {
  return `<div class="markdown prose"><p>Gradient descent updates parameters using the gradient. Gradient size matters.</p></div>`;
}
