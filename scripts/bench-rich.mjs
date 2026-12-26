import { preview } from "vite";
import { chromium } from "@playwright/test";
import { statSync } from "node:fs";
import { cpus } from "node:os";
const root = process.argv[2] || ".";
const server = await preview({
  root,
  configFile: false,
  base: "/chat-exportable/",
  preview: { port: 4291, strictPort: true, host: "127.0.0.1" },
});
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const page = await browser.newPage();
const result = {
  browser: browser.version(),
  platform: process.platform,
  cpu: cpus()[0].model,
  node: process.version,
};
const rows = (n) =>
  Array.from(
    { length: n },
    (_, i) =>
      "<tr><td>Region " +
      i +
      "</td><td>" +
      ((i * 7) % 41) +
      "</td><td>" +
      ((i * 5) % 31) +
      "</td></tr>",
  ).join("");
const header = "<tr><th>Area</th><th>Rain</th><th>Snow</th></tr>";
const cases = {
  spatial: {
    html:
      '<section data-layout="grid">' +
      Array.from(
        { length: 1000 },
        (_, i) => '<div class="card"><strong>Stage ' + i + "</strong><p>Observation</p></div>",
      ).join("") +
      "</section>",
  },
  quizzes: {
    html: "<form><fieldset><legend>Choice</legend><label><input type=radio name=q>One</label><label><input type=radio name=q>Two</label></fieldset><button type=submit>Save</button></form>".repeat(
      30,
    ),
  },
  charts: { html: ('<table data-chart="stacked">' + header + rows(24) + "</table>").repeat(25) },
  css: {
    text:
      "# Diagram\n\n\\#chatgpt-mermaid-x{font-family:Arial;}" +
      "#chatgpt-mermaid-x .node{fill:red;}".repeat(5000) +
      "Text",
  },
  math: {
    text: Array.from(
      { length: 80 },
      (_, i) => "$$\n\\int_0^" + i + "\\frac{x^{2}}{1+x}\\,dx\n$$",
    ).join("\n\n"),
  },
  table: { html: "<table>" + header + rows(1500) + "</table>" },
};
try {
  await page.addInitScript(() => {
    window.addEventListener("chat-exportable:offline-ready", () => {
      window.readyAt = performance.now();
    });
  });
  await page.goto("http://127.0.0.1:4291/chat-exportable/", { waitUntil: "domcontentloaded" });
  result.version = await page.evaluate(() => window.__chatExportable.version);
  result.interactiveMs = await page.evaluate(() => performance.now());
  await page.waitForFunction(() => window.readyAt > 0, null, { timeout: 60000 });
  result.readyMs = await page.evaluate(() => window.readyAt);
  for (const [kind, input] of Object.entries(cases)) {
    await page.evaluate((input) => {
      delete document.querySelector("#doc-article").dataset.ceRenderMs;
      const e = new Event("paste", { cancelable: true, bubbles: true });
      Object.defineProperty(e, "clipboardData", {
        value: { getData: (t) => (t === "text/plain" ? input.text : input.html) },
      });
      document.dispatchEvent(e);
    }, input);
    await page.waitForSelector("#doc-article[data-ce-render-ms]");
    const record = await page.evaluate(() => ({
      ...window.__chatExportable.getState(),
      heap: performance.memory.usedJSHeapSize,
    }));
    if (kind === "quizzes")
      Object.assign(
        record,
        await page.evaluate(() => {
          const nodes = document.querySelectorAll(".ce-component input");
          const samples = [];
          for (const el of nodes) {
            const t = performance.now();
            el.click();
            el.getBoundingClientRect();
            samples.push(performance.now() - t);
          }
          return { samples };
        }),
      );
    const start = performance.now();
    await page.click("#btn-export");
    const download = page.waitForEvent("download");
    await page.click('[data-export="html"]');
    const file = await (await download).path();
    result[kind] = {
      ...record,
      exportMs: performance.now() - start,
      inputBytes: Buffer.byteLength(input.html || input.text),
      exportBytes: statSync(file).size,
    };
  }
  result.sampledHeapMax = Math.max(...Object.keys(cases).map((k) => result[k].heap));
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
  server.httpServer.close();
}
