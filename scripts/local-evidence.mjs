import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const [root, out, ...files] = process.argv.slice(2);
if (!files.length) throw Error("Supply build root, private output directory and input paths");
mkdirSync(out, { recursive: true });
const server = await preview({
  root,
  configFile: false,
  base: "/chat-exportable/",
  preview: { port: 4286, host: "127.0.0.1", strictPort: true },
});
const browser = await chromium.launch();
const results = [];
try {
  for (const [i, file] of files.entries()) {
    const text = readFileSync(file, "utf8");
    const page = await browser.newPage({
      viewport: { width: 1180, height: 900 },
      serviceWorkers: "block",
    });
    const requests = [];
    await page.route("**/*", (r) => {
      if (!r.request().url().startsWith("http://127.0.0.1:4286/")) {
        requests.push(new URL(r.request().url()).origin);
        return r.abort();
      }
      return r.continue();
    });
    await page.goto("http://127.0.0.1:4286/chat-exportable/");
    await page.evaluate((text) => {
      const e = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "clipboardData", {
        value: { types: ["text/plain"], getData: (t) => (t === "text/plain" ? text : "") },
      });
      document.dispatchEvent(e);
    }, text);
    await page.waitForSelector("#doc-article[data-ce-render-ms]");
    await page.evaluate(() => document.fonts.ready);
    const data = await page.evaluate(() => ({
      ...window.__chatExportable.getState(),
      leaked: document.querySelector("#doc-article").textContent.includes("font-family:"),
      headings: [...document.querySelectorAll("[data-ce-heading]")].map((e) => e.textContent),
      formulas: [...document.querySelectorAll(".katex annotation")].map((e) => e.textContent),
      doi: document.querySelectorAll('a[href^="https://doi.org/"]').length,
      kinds: [...document.querySelectorAll("[data-recovery]")].map((e) => e.dataset.recovery),
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    const prefix = out + "/" + (i + 1);
    await page.screenshot({ path: prefix + ".png", fullPage: true });
    await page.pdf({ path: prefix + ".pdf", format: "A4", printBackground: true });
    await page.click("#btn-export");
    const download = page.waitForEvent("download");
    await page.click('[data-export="json"]');
    await (await download).saveAs(prefix + ".json");
    results.push({ ...data, requests, sha256: createHash("sha256").update(text).digest("hex") });
    await page.close();
  }
  writeFileSync(out + "/results.json", JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  server.httpServer.close();
}
