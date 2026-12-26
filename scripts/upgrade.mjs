import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const previous = process.argv[2];
if (!previous) throw Error("Pass the historical dist directory and its version");
const expected = process.argv[3] ?? "0.9.0";
const target = JSON.parse(readFileSync("package.json")).version;
const port = Number(process.env.CE_UPGRADE_PORT ?? 4284);
let old = true;
const base = "/chat-exportable/";
const server = await preview({
  configFile: false,
  base,
  preview: { host: "127.0.0.1", port, strictPort: true },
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
  await page.goto("http://127.0.0.1:" + port + base, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const before = await version();
  assert.equal(before, expected);
  await page.click("#btn-info");
  await page.click("#info-tab-about");
  await page.click("[data-locale=en]");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", {
      value: {
        getData: (mime) => (mime === "text/plain" ? "District\tValue\nHill\t2\nWest\t4" : ""),
      },
    });
    document.dispatchEvent(e);
  });
  await page.waitForSelector("#doc-article .ce-message");
  await page.click("#btn-more");
  await page.click("[data-more=save]");
  const stored = () => page.evaluate(() => localStorage.getItem("chat-exportable:sessions:v1"));
  const record = await stored();
  assert(record?.includes("District"));
  const recovered = record.includes("adaptive-aligned");
  if (!["0.9.0", "0.9.1", "0.10.0-alpha.1"].includes(before)) assert(recovered);
  old = false;
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page
    .waitForFunction((v) => window.__chatExportable?.version === v, target, { timeout: 10000 })
    .catch(() => page.reload());
  await page.waitForLoadState("networkidle");
  const after = await version();
  assert.equal(after, target);
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal(await stored(), record);
  await page.click("#btn-info");
  await page.click("#btn-empty-sessions");
  await page.click("[data-session-action=open]");
  await page.waitForSelector("#doc-article .ce-message");
  assert.match(await page.locator("#doc-article").innerText(), /District/);
  assert.equal(await page.locator("#doc-article .ce-space-grid").count(), Number(recovered));
  for (const format of ["json", "markdown", "html"]) {
    await page.click("#btn-export");
    const received = page.waitForEvent("download", { timeout: 15000 });
    await page.click("[data-export=" + format + "]");
    const bytes = readFileSync(await (await received).path(), "utf8");
    assert(bytes.includes("District"));
    if (format === "json")
      assert.deepEqual(
        JSON.parse(bytes).conversation.messages,
        JSON.parse(record)[0].ir.conversation.messages,
      );
  }
  assert((await page.pdf()).byteLength > 1000);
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
    JSON.stringify({
      browser: browser.version(),
      before,
      after,
      recovered,
      exports: 4,
      locale: "en",
      initial,
      full,
      offline,
    }),
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
