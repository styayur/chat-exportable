import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import assert from "node:assert/strict";
const site = process.env.CE_SITE_URL;
const out = process.env.CE_SCREENSHOTS;
const server = site
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 4392, strictPort: true } });
const base = site || "http://127.0.0.1:4392/chat-exportable/";
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const rows = [];
const text = readFileSync("tests/fixtures/empiria.md", "utf8");
try {
  for (const [id, width, data] of [
    ["desktop", 1380, text],
    ...[7, 64].map((n) => [
      "plain-" + n,
      1300,
      Array.from(
        { length: n },
        (_, i) => "## Section " + i + "\n\n" + "Some local text ".repeat(100),
      ).join("\n\n"),
    ]),
    ["mobile", 390, text],
    ["compact", 320, text],
    [
      "metrics",
      1300,
      Array.from(
        { length: 250 },
        (_, n) =>
          "## Part " +
          n +
          "\n\nA: -12.1%\n\nB: -14.7%\n\nC: -22.1%\n\n[Source](https://example.org/" +
          n +
          ")",
      ).join("\n\n"),
    ],
    [
      "large",
      1300,
      Array.from(
        { length: 650 },
        (_, n) => "## Section " + n + "\n\n" + "Some local text ".repeat(100),
      ).join("\n\n"),
    ],
  ]) {
    const p = await browser.newPage({
      serviceWorkers: "block",
      locale: "zh-CN",
      viewport: { width, height: 888 },
      isMobile: width < 500,
      hasTouch: width < 500,
    });
    const errors = [],
      external = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) external.push(r.url());
    });
    await p.goto(base, { waitUntil: "domcontentloaded" });
    const startup = await p.evaluate(() => performance.now());
    await p.evaluate((value) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { getData: (key) => (key === "text/plain" ? value : "") },
      });
      document.dispatchEvent(event);
    }, data);
    await p.waitForSelector("#doc-article[data-ce-render-ms]");
    const initial = await p.evaluate(() => window.__chatExportable.getState());
    const shot = async (name) => {
      if (out && data === text) await p.screenshot({ path: out + "/" + id + "-" + name + ".png" });
    };
    const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await shot("read");
    assert((await overflow()) <= 1);
    if (width < 500) {
      await p.click("#btn-toc");
      await shot("drawer");
      await p.keyboard.press("Escape");
    }
    await p.click("#tab-edit");
    await shot("edit");
    assert((await overflow()) <= 1);
    const updates = await p.evaluate(async () => {
      const input = document.querySelector("#edit-input"),
        article = document.querySelector("#doc-article");
      const updates = [];
      for (let i = 0; i < 3; i++) {
        let count = 0;
        const start = performance.now();
        const observer = new MutationObserver(() => {
          count++;
        });
        observer.observe(article, { childList: true, subtree: true });
        input.setSelectionRange(0, 0);
        for (const char of ["#", " ", "v", String(i), "\n", "\n"]) {
          input.setRangeText(char, input.selectionStart, input.selectionEnd, "end");
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const events = performance.now() - start;
        while (
          article.querySelector(".ce-heading")?.textContent !== "v" + i ||
          article.hasAttribute("aria-busy")
        ) {
          if (performance.now() - start > 15000) throw Error("Preview timed out");
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        observer.disconnect();
        const settled = performance.now() - start;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        updates.push({
          events,
          settled,
          paint: performance.now() - start,
          count,
          path: article.dataset.ceUpdate ?? "full",
          compute: Number(article.dataset.ceParseMs),
          render: Number(article.dataset.ceRenderMs),
        });
      }
      return updates;
    });
    assert(updates.every((r) => r.count === 1));
    await p.click("#tab-raw");
    assert.equal(await p.textContent("#raw-text"), data);
    await p.click("#tab-rendered");
    assert.equal(await p.locator(".toc-link").first().textContent(), "v2");
    assert((await overflow()) <= 1);
    if (data === text) {
      await p.emulateMedia({ colorScheme: "dark" });
      await shot("dark");
      await p.context().setOffline(true);
      await p.click("#btn-export");
      const download = p.waitForEvent("download");
      await p.click("[data-export=json]");
      const doc = JSON.parse(readFileSync(await (await download).path(), "utf8")).conversation;
      assert.equal(doc.title, "v2");
      assert.deepEqual(
        doc.analysis.metrics.map((group) => group.rows.length),
        [4, 3],
      );
      assert.equal(doc.messages[0].blocks.filter((b) => b.interaction).length, 1);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    rows.push({
      id,
      width,
      bytes: Buffer.byteLength(data),
      startup,
      initial,
      updates,
      overflow: await overflow(),
      ...(await p.evaluate(() => ({
        version: window.__chatExportable.version,
        headings: document.querySelectorAll(".toc-link").length,
        heap: performance.memory.usedJSHeapSize,
      }))),
      external,
      errors,
    });
    await p.close();
  }
  console.log(
    JSON.stringify({
      browser: browser.version(),
      node: process.version,
      cpu: cpus()[0].model,
      memory: totalmem(),
      platform: process.platform,
      base,
      rows,
    }),
  );
} finally {
  await browser.close();
  server?.httpServer.close();
}
