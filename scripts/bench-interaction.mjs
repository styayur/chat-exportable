import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync, statSync } from "node:fs";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
const server = await preview({
  root: process.argv[2] || ".",
  configFile: false,
  base: "/chat-exportable/",
  preview: { port: 4288, host: "127.0.0.1", strictPort: true },
});
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
try {
  const p = await browser.newPage();
  await p.goto("http://127.0.0.1:4288/chat-exportable/", { waitUntil: "domcontentloaded" });
  const result = await p.evaluate(() => ({
    version: window.__chatExportable.version,
    startup: performance.now(),
  }));
  const text = readFileSync("tests/fixtures/reanimation.md", "utf8").repeat(16);
  await p.evaluate((text) => {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", {
      value: { getData: (t) => (t === "text/plain" ? text : "") },
    });
    window.start = performance.now();
    document.dispatchEvent(e);
  }, text);
  await p.waitForSelector("#doc-article[data-ce-render-ms]");
  Object.assign(
    result,
    await p.evaluate(() => {
      const data = {
        ...window.__chatExportable.getState(),
        heap: performance.memory.usedJSHeapSize,
        visibleMs: performance.now() - window.start,
      };
      const sliders = document.querySelectorAll(".ce-interaction input");
      data.widgets = sliders.length;
      if (sliders.length) {
        const samples = [];
        for (let i = 0; i < 320; i++) {
          const slider = sliders[i % sliders.length],
            t = performance.now();
          slider.value = String((i % 101) / 100);
          slider.dispatchEvent(new Event("input", { bubbles: true }));
          slider.getBoundingClientRect();
          samples.push(performance.now() - t);
        }
        samples.sort((a, b) => a - b);
        data.updateMedianMs = samples[160];
        data.updateP95Ms = samples[304];
      }
      return data;
    }),
  );
  for (const kind of result.widgets ? ["html", "interactive"] : ["html"]) {
    await p.click("#btn-export");
    const event = p.waitForEvent("download");
    await p.click('[data-export="' + kind + '"]');
    const file = await (await event).path();
    const dest = file + ".html";
    const { copyFileSync } = await import("node:fs");
    copyFileSync(file, dest);
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(dest).href);
    result[kind] = {
      bytes: statSync(file).size,
      offlineMs: await page.evaluate(() => performance.now()),
      inputs: await page.locator(".ce-interaction input").count(),
    };
    await page.close();
  }
  console.log(
    JSON.stringify({
      ...result,
      browser: browser.version(),
      node: process.version,
      cpu: cpus()[0].model,
      platform: process.platform,
    }),
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
