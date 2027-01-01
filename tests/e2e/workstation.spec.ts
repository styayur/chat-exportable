import { expect, test } from "@playwright/test";
import { pasteAndWait, openMoreMenu, openExportMenu } from "./helpers";

test("opt-in recovery restores an interrupted edit and retains capture", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "first evidence" });
  await page.locator("#tab-edit").click();
  await page.locator("#keep-draft").check();
  await page.locator("#edit-input").fill("updated evidence");
  await expect(page.locator("#doc-article")).toContainText("updated evidence");
  await expect(page.locator("#keep-draft")).toHaveAttribute("data-persisted", "true");
  await page.close();
  page = await context.newPage();
  await page.goto("/");
  await page.locator("#btn-info").click();
  await page.locator("#recover-drafts button").first().click();
  await expect(page.locator("#edit-input")).toHaveValue("updated evidence");
  await page.locator("#tab-raw").click();
  await expect(page.locator("#raw-text")).toHaveText("first evidence");
});

test("selects only requested items in a local batch", async ({ page }) => {
  await page.goto("/");
  await page.locator("#btn-info").click();
  await page.locator("#local-file").setInputFiles({
    name: "conversations.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify(
        ["alpha", "beta"].map((name) => ({
          name,
          chat_messages: [{ sender: "human", text: name }],
        })),
      ),
    ),
  });
  await page.locator("#import-queue input").first().uncheck();
  await page.locator("#import-queue button").last().click();
  await expect(page.locator("#import-queue output")).toContainText("1 saved");
  await page.locator("#btn-empty-sessions").click();
  await expect(page.locator(".session-item")).toHaveCount(1);
  await expect(page.locator(".session-item")).toContainText("beta");
});

test("CEA default omits raw material, opt-in restores it, damaged input preserves current document", async ({
  page,
}, info) => {
  await page.goto("/");
  await pasteAndWait(page, { html: "<p>Evidence</p><!--hidden-original-->", text: "Evidence" });
  await openExportMenu(page);
  await page.locator("[data-export=settings]").click();
  await page.locator("#original-material").check();
  await page.locator("#apply-export").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=cea]").click(),
  ]);
  const path = info.outputPath("test.cea");
  await download.saveAs(path);
  await page.reload();
  await page.locator("#btn-info").click();
  await page.locator("#local-file").setInputFiles(path);
  await expect(page.locator("#doc-article")).toContainText("Evidence");
  await expect(page.locator("#raw-html")).toContainText("hidden-original");
  await page.locator("#btn-info").click();
  await page
    .locator("#local-file")
    .setInputFiles({ name: "damaged.cea", mimeType: "application/zip", buffer: Buffer.from("PK") });
  await expect(page.locator("#import-queue output")).toContainText("ZIP");
  await expect(page.locator("#doc-article")).toContainText("Evidence");
});
test("migrates legacy records once, restores from trash, keeps old revision after a failed transaction", async ({
  page,
}) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "Old record" });
  await openMoreMenu(page);
  await page.locator("[data-more=ir]").click();
  const ir = JSON.parse(await page.locator("#ir-pre").innerText());
  await page.evaluate((ir) => {
    localStorage.setItem(
      "chat-exportable:sessions:v1",
      JSON.stringify([
        {
          id: "legacy",
          title: "Old record",
          format: "plain",
          messageCount: 1,
          savedAt: "2026-01-01T00:00:00Z",
          ir,
        },
      ]),
    );
    return new Promise<void>((resolve) => {
      const db = indexedDB.open("chat-exportable:workstation");
      db.onsuccess = () => {
        const tx = db.result.transaction("meta", "readwrite");
        tx.objectStore("meta").delete("migrated");
        tx.oncomplete = () => {
          db.result.close();
          resolve();
        };
      };
    });
  }, ir);
  await page.reload();
  await page.locator("#btn-info").click();
  await page.locator("#btn-empty-sessions").click();
  await expect(page.locator(".session-item")).toHaveCount(1);
  await page.locator("[data-session-action=delete]").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator(".session-item")).toHaveCount(0);
  await page.locator("#library-tools button").filter({ hasText: "Trash" }).click();
  await page.locator("[data-session-action=restore]").click();
  await expect(page.locator(".session-item")).toHaveCount(0);
  await page.locator("#library-tools button").filter({ hasText: "Library" }).click();
  await page.locator("[data-session-action=open]").click();
  await page.locator("#tab-edit").click();
  await page.locator("#edit-input").fill("second record");
  await openMoreMenu(page);
  await page.locator("[data-more=save]").click();
  await expect(page.locator("#toast")).toContainText(/saved|已保存/i);
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof real>) {
      const request = real.apply(this, args);
      if (this.name === "records") this.transaction.abort();
      return request;
    };
  });
  await page.locator("#edit-input").fill("failed edit");
  await openMoreMenu(page);
  await page.locator("[data-more=save]").click();
  await expect(page.locator("#toast")).toContainText(/failed|无法|失败|aborted/i);
  await openMoreMenu(page);
  await page.locator("[data-more=sessions]").click();
  await expect(page.locator(".session-main select option")).toHaveCount(2);
  await page.locator(".session-main select").selectOption("0");
  await page.locator("[data-session-action=open]").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#doc-article")).toContainText("Old record");
});

test("full backup verifies before commit and restores into a fresh database", async ({
  page,
  browser,
}, info) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "backup marker" });
  await openMoreMenu(page);
  await page.locator("[data-more=save]").click();
  await expect(page.locator("#toast")).toContainText(/saved|已保存/i);
  await page.locator("#btn-info").click();
  await page
    .locator("details")
    .filter({ has: page.locator("#backup-local") })
    .locator("summary")
    .click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#backup-local").click(),
  ]);
  const path = info.outputPath("test.cebackup");
  await download.saveAs(path);
  const clean = await browser.newPage();
  try {
    await clean.goto(page.url());
    await clean.locator("#btn-info").click();
    await clean.locator("#restore-local").setInputFiles({
      name: "broken.cebackup",
      mimeType: "application/zip",
      buffer: Buffer.from([1, 2]),
    });
    await expect(clean.locator("#backup-state")).toContainText("ZIP");
    await expect(clean.locator("#btn-empty-sessions")).toBeHidden();
    await clean.locator("#restore-local").setInputFiles(path);
    await expect(clean.locator("#backup-state")).toContainText("1 OK");
    await clean.locator("#btn-empty-sessions").click();
    await clean.locator("[data-session-action=open]").click();
    await expect(clean.locator("#doc-article")).toContainText("backup marker");
  } finally {
    await clean.close();
  }
});

test("organizes and splits a conversation, searches body and merges selected records", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto("/");
  await pasteAndWait(page, { text: "User: north\nAssistant: south needle" }, 2);
  await openMoreMenu(page);
  await page.locator("[data-more=organize]").click();
  await page.locator("#work-role").selectOption("tool");
  await page.locator("#work-apply").press("Enter");
  await expect(page.locator(".ce-message--tool")).toHaveCount(1);
  await openMoreMenu(page);
  await page.locator("[data-more=organize]").click();
  await page.locator("#work-split").click();
  await expect(page.locator("#organize")).toBeHidden();
  await openMoreMenu(page);
  await page.locator("[data-more=sessions]").click();
  await expect(page.locator(".session-item")).toHaveCount(2);
  const query = page.locator("#library-tools input[type=search]");
  await query.fill("needle");
  await expect(page.locator(".session-item:visible")).toHaveCount(1);
  await query.fill("");
  await expect(page.locator(".session-item:visible")).toHaveCount(2);
  await page.locator("#library-tools summary").click();
  await page.locator("#library-tools button").filter({ hasText: "Select visible" }).click();
  await page.locator("#library-tools button").filter({ hasText: "Merge text" }).click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#sessions-dialog")).toBeHidden();
  await expect(page.locator("#doc-article .ce-message")).toHaveCount(2);
  await expect(page.locator("#doc-article")).toContainText("needle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
});

test("cancelled settings never include private source in a CEA", async ({ page }, info) => {
  await page.goto("/");
  await pasteAndWait(page, { html: "<p>Shared</p><!--not-for-distribution-->", text: "Shared" });
  await openExportMenu(page);
  await page.locator("[data-export=settings]").click();
  await page.locator("#original-material").check();
  await page.keyboard.press("Escape");
  await openExportMenu(page);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=cea]").click(),
  ]);
  const path = info.outputPath("private.cea");
  await file.saveAs(path);
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(path).includes("not-for-distribution")).toBe(false);
});

test("cancel keeps previously attached files", async ({ page }, info) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "File test" });
  await openExportMenu(page);
  await page.locator("[data-export=settings]").click();
  await page.locator("#export-assets").setInputFiles({
    name: "evidence.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("preserved-attachment-marker"),
  });
  await page.locator("#apply-export").click();
  await page.locator("[data-export=settings]").click();
  await page.locator("#asset-summary + button").click();
  await page.keyboard.press("Escape");
  await openExportMenu(page);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=cea]").click(),
  ]);
  const path = info.outputPath("preserved.cea");
  await file.saveAs(path);
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(path).includes("preserved-attachment-marker")).toBe(true);
});

for (const keep of [false, true]) {
  test(`local HTML capture is available after reopening only when retained (keep=${keep})`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator("#btn-info").click();
    await page.locator("[data-info-tab=about]").click();
    await page.locator("[data-locale=en]").click();
    await expect(page.locator("#about-local-note")).toContainText("raw clipboard HTML");
    await page.locator("[data-locale=zh]").click();
    await expect(page.locator("#about-local-note")).toContainText("保留敏感原件");
    await page.keyboard.press("Escape");

    const html = "<p>Local example</p><!--original-only-->";
    await pasteAndWait(page, { html, text: "Local example" });
    if (keep) {
      await openExportMenu(page);
      await page.locator("[data-export=settings]").click();
      await page.locator("#original-material").check();
      await page.locator("#apply-export").click();
      await page.keyboard.press("Escape");
    }
    await openMoreMenu(page);
    await page.locator("[data-more=save]").click();
    await expect(page.locator("#toast")).toContainText("已保存");

    await page.reload();
    await page.locator("#btn-info").click();
    await page.locator("#btn-empty-sessions").click();
    await expect(page.locator("#sessions-note")).toContainText("若保存时保留了原件");
    await page.locator("[data-session-action=open]").click();
    await expect(page.locator("#doc-article")).toContainText("Local example");
    if (!keep) await expect(page.locator("#toast")).toContainText("此版本未保存原件");
    await page.locator("#tab-raw").click();
    if (keep) {
      await page.locator("#raw-tab-html").click();
      await expect(page.locator("#raw-html")).toHaveText(html);
    } else {
      await expect(page.locator("#raw-tab-html")).toBeDisabled();
      await expect(page.locator("#raw-html")).not.toContainText("original-only");
    }
  });
}
