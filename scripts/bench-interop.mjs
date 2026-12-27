import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { cpus, totalmem } from "node:os";
const root = resolve(process.env.CE_ROOT || ".");
const version = JSON.parse(readFileSync(resolve(root, "package.json"))).version;
const html = readFileSync("tests/fixtures/relations.html", "utf8");
const server = await preview({
  root,
  base: "/chat-exportable/",
  preview: { port: 4582, strictPort: true, host: "127.0.0.1" },
});
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const rows = [];
try {
  for (const [width, colorScheme] of [
    [1180, "dark"],
    [360, "light"],
    [1180, "light"],
    [360, "dark"],
    [1180, "long"],
  ]) {
    const long = colorScheme === "long";
    const page = await browser.newPage({
      locale: "zh-CN",
      colorScheme: long ? "light" : colorScheme,
      viewport: { width, height: 840 },
      serviceWorkers: "block",
    });
    const unexpected = [];
    page.on("request", (req) => {
      if (/^https?:/.test(req.url()) && !req.url().startsWith("http://127.0.0.1:4582/"))
        unexpected.push(req.url());
    });
    await page.goto("http://127.0.0.1:4582/chat-exportable/", { timeout: 120000 });
    await page.waitForFunction(() => window.__chatExportable);
    const data = await page.evaluate(
      async ({ html, long }) => {
        const text = long
          ? Array.from(
              { length: 1450 },
              (_, i) =>
                (i % 2 ? "Assistant" : "User") +
                ": " +
                i +
                " " +
                ("合成 Sample " + i + " ").repeat(65),
            ).join("\n")
          : "";
        const event = new Event("paste", { bubbles: true, cancelable: true });
        Object.defineProperty(event, "clipboardData", {
          value: {
            getData: (t) => (t === "text/html" && !long ? html : t === "text/plain" ? text : ""),
          },
        });
        const start = performance.now();
        document.dispatchEvent(event);
        const article = document.querySelector("#doc-article");
        async function wait(test) {
          while (!test()) {
            if (performance.now() - start > 90000) throw Error("render timeout");
            await new Promise((r) => requestAnimationFrame(r));
          }
        }
        await wait(() => article.querySelector(".ce-message"));
        const firstDomMs = performance.now() - start;
        await wait(() => article.dataset.ceRenderMs && !article.hasAttribute("aria-busy"));
        const completeMs = performance.now() - start;
        const entries = Array.from(article.querySelectorAll(".ce-media-entry"));
        return {
          firstDomMs,
          completeMs,
          bytes: new TextEncoder().encode(long ? text : html).length,
          dom: article.querySelectorAll("*").length,
          heap: performance.memory.usedJSHeapSize,
          overflow: document.documentElement.scrollWidth - innerWidth,
          height: article.scrollHeight,
          rows: entries.map((el) => el.offsetHeight),
          bars: article.querySelectorAll("svg g rect").length,
          swatches: article.querySelectorAll(".ce-swatch").length,
        };
      },
      { long, html },
    );
    if (!long && process.env.CE_SHOTS && (width === 1180) === (colorScheme === "dark")) {
      mkdirSync(process.env.CE_SHOTS, { recursive: true });
      await page
        .locator("#doc-article")
        .screenshot({
          path: resolve(process.env.CE_SHOTS, version + "-" + width + ".png"),
          timeout: 60000,
        });
    }
    rows.push({ width, colorScheme, ...data, unexpected });
    await page.close();
  }
  console.log(
    "JSON_RESULT " +
      JSON.stringify({
        version,
        provenance: "synthetic",
        capturedAt: null,
        env: {
          browser: browser.version(),
          node: process.version,
          cpu: cpus()[0].model,
          memory: totalmem(),
          os: process.platform,
        },
        rows,
      }),
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
