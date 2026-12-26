import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const previous = process.argv[2];
if (!previous) throw Error("Pass the 0.7.0 dist directory");
let old = true;
const base = "/chat-exportable/";
const server = await preview({
  configFile: false,
  base,
  preview: { host: "127.0.0.1", port: 4284, strictPort: true },
  plugins: [
    {
      name: "upgrade",
      configurePreviewServer(s) {
        s.middlewares.use((req, res, next) => {
          if (!old || !req.url.startsWith(base)) return next();
          const f = req.url.split("?")[0].slice(base.length) || "index.html";
          if (!/^(?:assets\/|icons\/)?[\w.-]+$/.test(f) || f.includes("..")) return next();
          try {
            const bytes = readFileSync(join(previous, f));
            res.setHeader(
              "Content-Type",
              f.endsWith(".js")
                ? "application/javascript"
                : f.endsWith(".css")
                  ? "text/css"
                  : f.endsWith(".html")
                    ? "text/html"
                    : "application/octet-stream",
            );
            res.end(bytes);
          } catch {
            res.writeHead(404).end();
          }
        });
      },
    },
  ],
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const version = () => page.evaluate(() => window.__chatExportable.version);
  const cache = () =>
    page.evaluate(async () => {
      const names = await caches.keys();
      const rows = [];
      for (const name of names) {
        const c = await caches.open(name);
        const urls = await c.keys();
        let bytes = 0;
        for (const req of urls) bytes += (await (await c.match(req)).arrayBuffer()).byteLength;
        rows.push({ name, count: urls.length, bytes });
      }
      return rows;
    });
  await page.goto("http://127.0.0.1:4284/chat-exportable/", { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const before = await version();
  assert.equal(before, "0.7.0");
  old = false;
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page
    .waitForFunction(() => window.__chatExportable?.version === "0.8.0", null, { timeout: 30000 })
    .catch(() => page.reload());
  await page.waitForLoadState("networkidle");
  const after = await version();
  assert.equal(after, "0.8.0");
  const initial = await cache();
  await page.click("#btn-info");
  await page.click("#info-tab-about");
  await page.click("#offline-all");
  await page.waitForFunction(
    () =>
      /完整离线就绪|Fully offline ready/.test(
        document.querySelector("#offline-result").textContent,
      ),
    null,
    { timeout: 60000 },
  );
  const full = await cache();
  await page.context().setOffline(true);
  await page.reload();
  const offline = await version();
  assert.equal(offline, after);
  console.log(
    JSON.stringify({ browser: browser.version(), before, after, initial, full, offline }),
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
