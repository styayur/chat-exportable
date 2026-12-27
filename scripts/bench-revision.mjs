import { preview } from "vite";
import { chromium } from "@playwright/test";
import { cpus, totalmem } from "node:os";
import assert from "node:assert/strict";
const old = process.argv[2];
const baseline = process.argv[3] || "0.9.0";
const versionUnderTest = process.argv[4] || "0.9.1";
if (!old) throw Error("Provide a v0.9.0 root containing dist");
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const rows = [];
const large = Array.from(
  { length: 650 },
  (_, i) => "## Section " + i + "\n\n" + "Some local text ".repeat(100),
).join("\n\n");
const cases = {
  paged: large,
  full: large,
  metrics: Array.from(
    { length: 250 },
    (_, i) =>
      "## Part " +
      i +
      "\n\nA: -12.1%\n\nB: -14.7%\n\nC: -22.1%\n\n[Source](https://example.org/" +
      i +
      ")",
  ).join("\n\n"),
  mixed: Array.from(
    { length: 140 },
    (_, i) => "## Unit " + i + "\n\n~~~js\nconst x = 10\n~~~\n\n**Measured**\n\n$x$",
  ).join("\n\n"),
};
try {
  for (let i = 0; i < 5; i++)
    for (const k of [i % 2, 1 - (i % 2)]) {
      const port = 4750 + 2 * i + k;
      const server = await preview({
        configFile: false,
        root: k ? "." : old,
        base: "/chat-exportable/",
        preview: { port, strictPort: true, host: "127.0.0.1" },
      });
      try {
        for (const [id, text] of Object.entries(cases)) {
          const page = await browser.newPage({ serviceWorkers: "block" });
          await page.goto("http://127.0.0.1:" + port + "/chat-exportable/");
          const version = await page.evaluate((text) => {
            const event = new Event("paste", { cancelable: true, bubbles: true });
            Object.defineProperty(event, "clipboardData", {
              value: { getData: (key) => (key === "text/plain" ? text : "") },
            });
            document.dispatchEvent(event);
            return window.__chatExportable.version;
          }, text);
          assert.equal(version, k ? versionUnderTest : baseline);
          await page.waitForSelector("#doc-article[data-ce-render-ms]");
          await page.click("#tab-edit");
          if (id === "full") await page.click("#edit-all");
          const samples = await page.evaluate(async () => {
            const input = document.querySelector("#edit-input"),
              article = document.querySelector("#doc-article");
            const samples = [];
            for (let n = 0; n < 3; n++) {
              const start = performance.now();
              input.setRangeText("# Revision " + n + "\n\n", 0, 0, "end");
              input.dispatchEvent(new Event("input", { bubbles: true }));
              while (
                article.querySelector(".ce-heading")?.textContent !== "Revision " + n ||
                article.hasAttribute("aria-busy")
              ) {
                if (performance.now() - start > 20000) throw Error("preview");
                await new Promise(requestAnimationFrame);
              }
              samples.push({
                ms: performance.now() - start,
                path: article.dataset.ceUpdate,
                heap: performance.memory.usedJSHeapSize,
              });
            }
            return samples;
          });
          rows.push({ i, version, id, bytes: Buffer.byteLength(text), samples });
          await page.close();
        }
      } finally {
        server.httpServer.close();
      }
    }
  const med = (arr) => arr.sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  const summary = Object.keys(cases).map((id) => {
    const [before, after] = [baseline, versionUnderTest].map((v) =>
      med(
        rows
          .filter((r) => r.version === v && r.id === id)
          .map((r) => med(r.samples.map((s) => s.ms))),
      ),
    );
    return { id, before, after, percent: 100 * (after / before - 1) };
  });
  console.log(
    JSON.stringify({
      summary,
      rows,
      browser: browser.version(),
      cpu: cpus()[0].model,
      node: process.version,
      platform: process.platform,
      memory: totalmem(),
    }),
  );
} finally {
  await browser.close();
}
