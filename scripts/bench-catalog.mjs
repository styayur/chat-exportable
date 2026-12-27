import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { cpus, totalmem } from "node:os";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(process.env.CE_ROOT || ".");
const version = JSON.parse(readFileSync(resolve(root, "package.json"))).version;
const server = await createServer({
  root,
  server: { port: 4584, host: "127.0.0.1", strictPort: true, hmr: false },
});
await server.listen();
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.goto("http://127.0.0.1:4584/chat-exportable/", { timeout: 90000 });
  await page.waitForFunction(() => window.__chatExportable);
  const rows = await page.evaluate(async () => {
    const library = await import("./src/ui/library.ts");
    const { buildConversation } = await import("./src/core/conversation.ts");
    const rows = [];
    let previous = 0;
    for (const size of [100, 1000, 10000]) {
      const start = performance.now();
      for (let i = previous; i < size; i += 100) {
        const docs = Array.from({ length: 100 }, (_, k) => {
          const n = i + k;
          const doc = buildConversation({
            html: "",
            text:
              "# Document " +
              n +
              "\n\n" +
              "线性代数 示例 text ".repeat(4) +
              (n === 78 ? "海岸变迁" : "序号 " + n),
          }).conversation;
          return library.prepare(doc, [], false, "s" + n);
        });
        await library.commit(await Promise.all(docs));
      }
      const importMs = performance.now() - start;
      const items = await library.records();
      if (items.length !== size) throw Error("Incomplete batch");
      const search = library.createCatalog?.(items);
      const runs = [];
      for (let k = 0; k < 2; k++) {
        const begin = performance.now();
        const results = [];
        if (search) results.push(...(await search("海岸")));
        else for (const info of items) if (await library.matches(info, "海岸")) results.push(info);
        runs.push(performance.now() - begin);
        if (results.length !== 1 || (results[0].info ?? results[0]).id !== "s78")
          throw Error("Wrong search result");
      }
      rows.push({
        size,
        added: size - previous,
        importMs,
        runs,
        usedHeap: performance.memory.usedJSHeapSize,
      });
      previous = size;
    }
    return rows;
  });
  console.log(
    "JSON_RESULT " +
      JSON.stringify({
        version,
        provenance: "synthetic",
        capturedAt: null,
        env: {
          browser: browser.version(),
          cpu: cpus()[0].model,
          node: process.version,
          memory: totalmem(),
          platform: process.platform,
        },
        rows,
      }),
  );
} finally {
  await browser.close();
  await server.close();
}
