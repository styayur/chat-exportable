import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { chromium } from "@playwright/test";

const PORT = Number(process.env.CE_BENCH_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}/chat-exportable/`;
const SIZES = [
  { label: "10 KB", bytes: 10 * 1024 },
  { label: "100 KB", bytes: 100 * 1024 },
  { label: "1 MB", bytes: 1024 * 1024 },
];
const ITERATIONS = 3;

const LONG_PROSE_ZH =
  "为了模拟真实长回答中的大段说明文字，这一段刻意写得更长：它包含背景、假设、推理步骤、注意事项与实际例子，并混合少量 English words、数字 12345 与标点符号。";

function buildMarkdown(bytes, docIndex) {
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
  const parts = [`# 性能基准文档 ${docIndex}\n\n`];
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

async function waitForServer(url, timeoutMs = 120000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function startPreview() {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const child = spawn(npm, ["run", "preview", "--", "--port", String(PORT), "--strictPort"], {
    cwd: process.cwd(),
    stdio: "ignore",
    shell: process.platform === "win32",
    detached: false,
  });
  return child;
}

function stopPreview(child) {
  if (!child || child.killed) return;
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function dirSize(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? await dirSize(full) : (await stat(full)).size;
  }
  return total;
}

async function main() {
  const alreadyRunning = await waitForServer(BASE_URL, 1500).catch(() => false);
  const preview = alreadyRunning ? null : startPreview();
  const cleanup = () => stopPreview(preview);
  process.on("exit", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });

  if (!(await waitForServer(BASE_URL, 120000))) {
    throw new Error(`Preview server did not become ready at ${BASE_URL}`);
  }

  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "zh-CN" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(BASE_URL, { waitUntil: "networkidle" });

  const version=await page.evaluate(()=>window.__chatExportable.version);
  const rows = [];
  let docIndex = 0;
  for (const size of SIZES) {
    const samples = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      docIndex += 1;
      const input = buildMarkdown(size.bytes, docIndex);
      const title = `性能基准文档 ${docIndex}`;
      const heapBefore = await page.evaluate(() => {
        const perf = performance;
        return perf.memory ? perf.memory.usedJSHeapSize : null;
      });
      await page.evaluate(
        ({ textData, expectedTitle }) =>
          new Promise((resolve) => {
            const article = document.getElementById("doc-article");
            const titleNode = document.getElementById("doc-title");
            delete article.dataset.ceRenderMs;
            const finish = () => {
              if (
                titleNode.textContent === expectedTitle &&
                article.dataset.ceRenderMs !== undefined &&
                article.getAttribute("aria-busy") !== "true"
              ) {
                observer.disconnect();
                resolve();
              }
            };
            const observer = new MutationObserver(finish);
            observer.observe(titleNode, { childList: true, characterData: true, subtree: true });
            observer.observe(article, { attributes: true, childList: false, subtree: false });
            const event = new Event("paste", { bubbles: true, cancelable: true });
            Object.defineProperty(event, "clipboardData", {
              value: { getData: (type) => (type === "text/plain" ? textData : "") },
            });
            document.dispatchEvent(event);
            setTimeout(finish, 20000);
          }),
        { textData: input, expectedTitle: title },
      );
      const state = await page.evaluate(() => window.__chatExportable.getState());
      const heapAfter = await page.evaluate(() => {
        const perf = performance;
        return perf.memory ? perf.memory.usedJSHeapSize : null;
      });
      samples.push({
        target: size.label,
        inputBytes: Buffer.byteLength(input, "utf8"),
        parseMs: state.parseMs ?? 0,
        renderMs: state.renderMs ?? 0,
        totalMs: (state.parseMs ?? 0) + (state.renderMs ?? 0),
        codeHighlighted: state.codeBlocksHighlighted,
        codePlain: state.codeBlocksPlain,
        mathRendered: state.mathRendered,
        heapDeltaMB:
          heapBefore != null && heapAfter != null ? Math.max(0, (heapAfter - heapBefore) / (1024 * 1024)) : null,
      });
    }
    samples.sort((a, b) => a.totalMs - b.totalMs);
    rows.push(samples[Math.floor(samples.length / 2)]);
  }

  const browserVersion = browser.version();
  await context.close();
  await browser.close();
  cleanup();

  const env = {
    date: new Date().toISOString(),
    browser: `Chromium ${browserVersion}`,
    platform: `${os.platform()} ${os.arch()}`,
    cpus: os.cpus()[0]?.model ?? "unknown",
    totalMemGB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    node: process.version,
  };

  console.log("## Environment");
  console.log("");
  console.log(`- Date: ${env.date}`);
  console.log(`- Browser: ${env.browser} (Playwright, headless)`);
  console.log(`- Platform: ${env.platform}`);
  console.log(`- CPU: ${env.cpus}`);
  console.log(`- Memory: ${env.totalMemGB} GB`);
  console.log("- Runner: `npm run bench:browser` against production build via `vite preview`");
  console.log("- Input: synthetic Markdown corpus (headings, prose, lists, tables, inline/block math, TypeScript code)");
  console.log("- Iterations: 3, median reported; timings from `window.__chatExportable.getState()` (real `performance.now()`)");
  console.log("");
  console.log("## Results");
  console.log("");
  console.log("| Target | Input (UTF-8) | Parse ms | Render ms | Total ms | Highlighted code | Plain code | Math | Heap delta MB |");
  console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const row of rows) {
    console.log(
      `| ${row.target} | ${(row.inputBytes / 1024).toFixed(1)} KiB | ${row.parseMs.toFixed(2)} | ${row.renderMs.toFixed(2)} | ${row.totalMs.toFixed(2)} | ${row.codeHighlighted} | ${row.codePlain} | ${row.mathRendered} | ${row.heapDeltaMB == null ? "n/a" : row.heapDeltaMB.toFixed(1)} |`,
    );
  }

  try {
    const total = await dirSize(path.resolve(process.cwd(), "dist"));
    console.log("");
    console.log(`Built dist size on disk: ${(total / 1024 / 1024).toFixed(2)} MiB`);
  } catch {
    // ignore
  }

  if (errors.length) {
    console.log("");
    console.log("Page errors observed:", errors);
    process.exitCode = 1;
  }
  console.log("");
  console.log("JSON_RESULT " + JSON.stringify({ version,env, rows }));
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
