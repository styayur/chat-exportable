import { createServer } from "node:http";
import { test, expect } from "@playwright/test";
import { pasteAndWait, readFixture, openMoreMenu, openExportMenu } from "./helpers";
test("preserves chart marks and compact media, requires authorization, edits by stable id", async ({
  page,
}) => {
  const external: string[] = [];
  const server = createServer((req, res) => {
    external.push(req.headers.referer ?? "");
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing test origin");
    await page.goto("/");
    await pasteAndWait(page, {
      html: readFixture("relations.html").replaceAll(
        "https://example.org/images/",
        "http://127.0.0.1:" + address.port + "/images/",
      ),
    });
    for (const [width, theme] of [
      [360, "dark"],
      [1180, "light"],
    ] as const) {
      await page.setViewportSize({ width, height: 780 });
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator(".ce-legend .ce-series")).toHaveCount(2);
      await expect(page.locator(".ce-chart-frame svg g rect")).toHaveCount(6);
      await expect(page.locator(".ce-media-entry")).toHaveCount(2);
      await expect(page.locator(".ce-media-entry .ce-media-url").first()).toBeHidden();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    }
    await openMoreMenu(page);
    await page.locator("[data-more=load-media]").click();
    await page.keyboard.press("Escape");
    expect(external).toEqual([]);
    await openMoreMenu(page);
    await page.locator("[data-more=organize]").click();
    const option = page.locator("#work-node option").filter({ hasText: "v0.10.1" });
    await page.locator("#work-node").selectOption({ label: await option.innerText() });
    await page.locator("#work-text").fill("Series Blue");
    await page.locator("#work-stage").press("Enter");
    await page.locator("#work-undo").click();
    await page.locator("#work-redo").click();
    await page.locator("#work-apply").press("Enter");
    await expect(page.locator(".ce-legend")).toContainText("Series Blue");
    await expect(page.locator(".ce-chart-frame svg g rect")).toHaveCount(6);
    await openMoreMenu(page);
    await page.locator("[data-more=load-media]").click();
    await page.locator("#confirm-ok").click();
    await expect(page.locator(".ce-media-entry img")).toHaveCount(2);
    expect(external).toEqual(["", ""]);
  } finally {
    server.close();
  }
});
test("bounded reading, whole-document export, find and keyboard select", async ({ page }) => {
  await page.goto("/");
  await pasteAndWait(page, {
    text: Array.from(
      { length: 650 },
      (_, i) => (i % 2 ? "User" : "Assistant") + ": marker" + i,
    ).join("\n"),
  });
  await expect(page.locator(".ce-message")).toHaveCount(100);
  await page.locator("#read-next").click();
  await expect(page.locator(".ce-message").first()).toContainText("marker100");
  await openExportMenu(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=json]").click(),
  ]);
  const { readFileSync } = await import("node:fs");
  expect(
    JSON.parse(readFileSync(await download.path(), "utf8")).conversation.messages,
  ).toHaveLength(650);
  await page.keyboard.press("Control+f");
  await page.locator("#search-input").fill("marker649");
  await expect(page.locator("#doc-article mark").last()).toContainText("marker649");
  await expect(page.locator(".ce-message")).toHaveCount(650);
});

test("recovers a missing or corrupted derivative index without changing stored revisions", async ({
  page,
}) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "# Catalog\n\n书目 海岸变迁" });
  await openMoreMenu(page);
  await page.locator("[data-more=save]").click();
  await expect(page.locator("#toast")).toContainText(/saved|已保存/i);
  for (const corrupt of [false, true]) {
    await page.evaluate(async (corrupt) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("chat-exportable:workstation");
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["records", "meta"], "readwrite");
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          const infos = tx.objectStore("records").getAll();
          infos.onsuccess = () => {
            const row = infos.result[0];
            if (row.versions.length !== 1) tx.abort();
            const meta = tx.objectStore("meta"),
              key = "search:1:" + row.id;
            if (!corrupt) meta.delete(key);
            else {
              const entry = meta.get(key);
              entry.onsuccess = () => {
                const value = entry.result;
                value.filter.bits.fill(0);
                meta.put(value, key);
              };
            }
          };
        };
      });
    }, corrupt);
    await openMoreMenu(page);
    await page.locator("[data-more=sessions]").click();
    await page.locator("#library-tools input[type=search]").fill("海岸");
    await expect(page.locator(".session-item mark")).toHaveText("海岸");
    await page.locator("[data-session-action=open]").click();
    await expect(page.locator(".ce-search-hit")).toHaveText("海岸");
    await page.keyboard.press("Escape");
  }
});

test("split and merge retain an attachment and inline reference with no implicit raw capture", async ({
  page,
}) => {
  await page.goto("/");
  await pasteAndWait(
    page,
    {
      html: '<div data-message-author-role="user"><p>Question</p></div><div data-message-author-role="assistant"><p>Read <cite><a href="https://example.org/answer">answer</a></cite></p></div><!--private-raw-->',
    },
    2,
  );
  await openExportMenu(page);
  await page.locator("[data-export=settings]").click();
  await page
    .locator("#export-assets")
    .setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("asset-search-token"),
    });
  await page.locator("#apply-export").click();
  // Escape should dismiss the reopened menu, never cancel the asynchronous file read.
  await expect(page.locator("#export-settings")).toBeHidden();
  await expect(page.locator("#export-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await openMoreMenu(page);
  await page.locator("[data-more=organize]").click();
  await page.locator("#work-split").click();
  await expect(page.locator("#organize")).toBeHidden();
  await openMoreMenu(page);
  await page.locator("[data-more=sessions]").click();
  await page.locator("#library-tools input[type=search]").fill("asset-search-token");
  await expect(page.locator(".session-item mark")).toHaveCount(2);
  await page.locator("#library-tools summary").click();
  await page.locator("#library-tools button").filter({ hasText: "Select visible" }).click();
  await page.locator("#library-tools button").filter({ hasText: "Merge text" }).click();
  await expect(page.locator("#sessions-dialog")).toBeHidden();
  await expect(page.locator('#doc-article a[href="https://example.org/answer"]')).toHaveCount(1);
  await openExportMenu(page);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=cea]").click(),
  ]);
  const { readFileSync } = await import("node:fs");
  const { readZip } = await import("../../src/export/zip");
  const entries = readZip(readFileSync(await file.path()));
  expect(Object.keys(entries).filter((k) => k.startsWith("assets/"))).toEqual([
    "assets/attachments/0.txt",
  ]);
  expect(new TextDecoder().decode(entries["assets/attachments/0.txt"])).toBe("asset-search-token");
  expect(Object.keys(entries).some((k) => k.startsWith("original/"))).toBe(false);
});
