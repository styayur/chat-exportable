import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";

interface BenchRow {
  format: "markdown" | "html";
  target: string;
  inputBytes: number;
  inputChars: number;
  parseMs: number;
  renderMs: number;
  totalMs: number;
  messages: number;
  blocks: number;
  codeBlocks: number;
  mathCount: number;
  tableCount: number;
  heapDeltaMB: number;
  renderCounts: { code: number; math: number };
}

const SIZES = [
  { label: "10 KB", bytes: 10 * 1024 },
  { label: "100 KB", bytes: 100 * 1024 },
  { label: "1 MB", bytes: 1024 * 1024 },
];

const LONG_PROSE_ZH =
  "为了模拟真实长回答中的大段说明文字，这一段刻意写得更长：它包含背景、假设、推理步骤、注意事项与实际例子，并混合少量 English words、数字 12345 与标点符号。";

function buildMarkdown(bytes: number): string {
  const section = [
    "## 性能测试小节 Performance section",
    "",
    LONG_PROSE_ZH.repeat(18),
    "",
    "这是一段中英混排的正文，用来模拟真实长回答中的说明文字。The quick brown fox jumps over the lazy dog, again and again, to approximate a realistic paragraph of generated prose with inline `code`, **bold**, *italic*, and a [link](https://example.com/page).",
    "",
    "- 第一项列表内容 with some English words",
    "- 第二项列表内容",
    "  - 嵌套子项 A",
    "  - 嵌套子项 B",
    "",
    "| 名称 | 数值 | 说明 |",
    "| :--- | :---: | ---: |",
    "| alpha | 1 | 第一行说明文字 |",
    "| beta | 2 | 第二行说明文字 |",
    "",
    "行内公式 $a^2 + b^2 = c^2$ 与块级公式：",
    "",
    "$$",
    "\\int_0^1 x^2 \\, dx = \\frac{1}{3}",
    "$$",
    "",
    "```typescript",
    "export function add(a: number, b: number): number {",
    "  return a + b;",
    "}",
    "```",
    "",
    "> 引用段落：保持内容真实与可移植。",
    "",
    "---",
    "",
  ].join("\n");
  const parts: string[] = ["# 性能基准文档\n\n"];
  let total = Buffer.byteLength(parts[0], "utf8");
  let index = 0;
  while (total < bytes) {
    index += 1;
    const chunk = `${section}\n<!-- section ${index} -->\n`;
    parts.push(chunk);
    total += Buffer.byteLength(chunk, "utf8");
  }
  return parts.join("");
}

function buildChatGptHtml(bytes: number): string {
  const turn = (index: number) => {
    const userId = `synthetic-u${index}`;
    const assistantId = `synthetic-a${index}`;
    return `<article data-testid="conversation-turn-${index * 2 - 1}"><div data-message-author-role="user" data-message-id="${userId}"><div class="whitespace-pre-wrap">请解释第 ${index} 个问题，并给出一个示例。Explain item ${index} with an example.</div></div></article>
<article data-testid="conversation-turn-${index * 2}"><div data-message-author-role="assistant" data-message-id="${assistantId}"><div class="markdown prose"><h2>第 ${index} 节回答</h2><p>${LONG_PROSE_ZH.repeat(12)}</p><p>${LONG_PROSE_ZH.repeat(12)}</p><p>${LONG_PROSE_ZH.repeat(12)}</p><p>这是合成的 ChatGPT 风格回答段落，用于基准测试渲染性能。Inline math <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>θ</mi></mrow><annotation encoding="application/x-tex">\\theta</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">θ</span></span> and <code>learning_rate</code>.</p><div class="katex-display"><span class="katex"><span class="katex-mathml"><math><semantics><mrow></mrow><annotation encoding="application/x-tex">\\theta_{t+1} = \\theta_t - \\eta \\nabla L(\\theta_t)</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">θ</span></span></div><ul><li>要点一</li><li>要点二</li></ul><table><thead><tr><th>名称</th><th>值</th></tr></thead><tbody><tr><td>alpha</td><td>1</td></tr><tr><td>beta</td><td>2</td></tr></tbody></table><pre><div class="code-head"><span>python</span></div><code class="language-python"><span class="line">def step(theta, grad, lr=0.1):</span>
<span class="line">    return theta - lr * grad</span></code></pre></div></div></article>`;
  };
  const parts = ['<div class="conversation">'];
  let total = Buffer.byteLength('<div class="conversation"></div>', "utf8");
  let index = 0;
  while (total < bytes) {
    index += 1;
    const chunk = turn(index);
    parts.push(chunk);
    total += Buffer.byteLength(chunk, "utf8");
  }
  parts.push("</div>");
  return parts.join("\n");
}

async function dirSize(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await dirSize(full);
    else total += (await stat(full)).size;
  }
  return total;
}

async function main(): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/chat-exportable/",
    pretendToBeVisual: true,
  });
  const win = dom.window as unknown as Record<string, unknown>;
  const g = globalThis as Record<string, unknown>;
  g.window = dom.window;
  g.document = dom.window.document;
  g.DOMParser = dom.window.DOMParser;
  g.Node = dom.window.Node;
  g.NodeFilter = dom.window.NodeFilter;
  g.Element = dom.window.Element;
  g.HTMLElement = dom.window.HTMLElement;
  g.HTMLButtonElement = dom.window.HTMLButtonElement;
  g.Event = dom.window.Event;
  g.CustomEvent = dom.window.CustomEvent;
  g.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
  void win;

  if (typeof (g.gc as (() => void) | undefined) !== "function") {
    console.warn("Warning: --expose-gc not enabled; memory numbers are less reliable.");
  }

  const { buildConversation } = await import("../src/core/conversation.ts");
  const { clearMathCache } = await import("../src/render/math.ts");
  const { renderConversationInto } = await import("../src/render/renderConversation.ts");

  const rows: BenchRow[] = [];
  const ITERATIONS = 3;

  for (const size of SIZES) {
    for (const format of ["markdown", "html"] as const) {
      const input =
        format === "markdown" ? buildMarkdown(size.bytes) : buildChatGptHtml(size.bytes);
      const payload = format === "markdown" ? { html: "", text: input } : { html: input, text: "" };

      const samples: BenchRow[] = [];
      for (let i = 0; i < ITERATIONS; i += 1) {
        clearMathCache();
        (g.gc as (() => void) | undefined)?.();
        const heapBefore = process.memoryUsage().heapUsed;
        const { conversation, timings: parseTimings } = buildConversation(payload);

        const container = document.createElement("div");
        document.body.appendChild(container);
        const rendered = await renderConversationInto(container, conversation, {
          mode: "app",
          locale: "zh",
          highlight: true,
          mermaidRenderer: async () => ({ ok: false, error: "benchmark-corpus-has-no-mermaid" }),
        });
        container.remove();
        (g.gc as (() => void) | undefined)?.();
        const heapAfter = process.memoryUsage().heapUsed;

        samples.push({
          format,
          target: size.label,
          inputBytes: Buffer.byteLength(input, "utf8"),
          inputChars: input.length,
          parseMs: parseTimings.totalMs,
          renderMs: rendered.timings.renderMs,
          totalMs: parseTimings.totalMs + rendered.timings.renderMs,
          messages: conversation.messages.length,
          blocks: conversation.stats.blockCount,
          codeBlocks: conversation.stats.codeBlockCount,
          mathCount: conversation.stats.mathCount,
          tableCount: conversation.stats.tableCount,
          heapDeltaMB: Math.max(0, (heapAfter - heapBefore) / (1024 * 1024)),
          renderCounts: {
            code: rendered.timings.codeBlocksHighlighted + rendered.timings.codeBlocksPlain,
            math: rendered.timings.mathRendered,
          },
        });
      }
      samples.sort((a, b) => a.totalMs - b.totalMs);
      rows.push(samples[Math.floor(samples.length / 2)]);
    }
  }

  const env = {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    cpus: (await import("node:os")).cpus()[0]?.model ?? "unknown",
    totalMemGB: Number(((await import("node:os")).totalmem() / 1024 ** 3).toFixed(1)),
    date: new Date().toISOString(),
  };

  console.log("## Environment");
  console.log("");
  console.log(`- Date: ${env.date}`);
  console.log(`- Node: ${env.node}`);
  console.log(`- Platform: ${env.platform}`);
  console.log(`- CPU: ${env.cpus}`);
  console.log(`- Memory: ${env.totalMemGB} GB`);
  console.log("- Runner: `npm run bench` (Node + jsdom, real parse + DOM render + real Shiki/KaTeX)");
  console.log("- Iterations: 3, median reported");
  console.log("");
  console.log("## Results");
  console.log("");
  console.log(
    "| Format | Target | Input (UTF-8) | Parse ms | Render ms | Total ms | Messages | Blocks | Code blocks | Math | Tables | Heap delta MB |",
  );
  console.log("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const row of rows) {
    console.log(
      `| ${row.format} | ${row.target} | ${(row.inputBytes / 1024).toFixed(1)} KiB | ${row.parseMs.toFixed(2)} | ${row.renderMs.toFixed(2)} | ${row.totalMs.toFixed(2)} | ${row.messages} | ${row.blocks} | ${row.codeBlocks} | ${row.mathCount} | ${row.tableCount} | ${row.heapDeltaMB.toFixed(1)} |`,
    );
  }

  let bundle: Record<string, number> | null = null;
  try {
    const dist = path.resolve(process.cwd(), "dist");
    const files = await readdir(dist);
    if (files.length) {
      bundle = {
        "dist total bytes": await dirSize(dist),
      };
    }
  } catch {
    bundle = null;
  }
  console.log("");
  console.log("## Bundle");
  console.log("");
  if (bundle) {
    console.log(`- Built dist size on disk: ${(bundle["dist total bytes"] / 1024 / 1024).toFixed(2)} MiB`);
    const manifestPath = path.resolve(process.cwd(), "dist", ".vite", "manifest.json");
    try {
      const raw = await readFile(manifestPath, "utf8");
      const manifest = JSON.parse(raw) as Record<string, { file?: string }>;
      const main = manifest["index.html"]?.file;
      if (main) console.log(`- Main entry: ${main}`);
    } catch {
      // manifest not emitted; ignore
    }
  } else {
    console.log("- `dist/` not found; run `npm run build` before `npm run bench` for bundle size.");
  }

  console.log("");
  console.log("JSON_RESULT " + JSON.stringify({ env, rows }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
