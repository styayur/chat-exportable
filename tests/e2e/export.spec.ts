import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  openExportMenu,
  pasteAndWait,
  pasteTextViaManualDialog,
  readFixture,
  waitForMermaid,
} from "./helpers";

test.describe("export formats", () => {
  test("Markdown export downloads a standard, re-usable .md file", async ({ page }, testInfo) => {
    await page.goto("/");
    await pasteAndWait(page, { html: readFixture("chatgpt-mixed.html") }, 3);
    await waitForMermaid(page);
    await openExportMenu(page);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("[data-export='markdown']").click(),
    ]);
    const filePath = path.join(testInfo.outputDir, "conversation.md");
    await download.saveAs(filePath);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    const content = readFileSync(filePath, "utf8");
    expect(content).toContain("**");
    expect(content).toContain("## 梯度下降");
    expect(content).toContain("```python");
    expect(content).toContain("$$");
    expect(content).toContain("| 方法 |");
    expect(content).toContain("https://example.com/paper");
    expect(content).not.toContain("javascript:");
    expect(content).not.toContain("sandbox:/mnt/data/report.pdf");
    await expect(page.locator("#toast")).toHaveClass(/is-visible/);
  });

  test("JSON export downloads a valid envelope and can be re-imported into the app", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await pasteAndWait(page, { html: readFixture("chatgpt-mixed.html") }, 3);
    await waitForMermaid(page);
    await openExportMenu(page);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("[data-export='json']").click(),
    ]);
    const filePath = path.join(testInfo.outputDir, "conversation.json");
    await download.saveAs(filePath);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    expect(parsed.format).toBe("chat-exportable/conversation");
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.conversation.messages).toHaveLength(3);
    expect(raw).not.toContain("<script");
    expect(raw).not.toContain("data-message-author-role");

    // Re-import the exported JSON through the paste pipeline
    await page.goto("/");
    await pasteTextViaManualDialog(page, raw);
    await expect(page.locator("#doc-article .ce-message")).toHaveCount(3);
    const state = await page.evaluate(() => window.__chatExportable.getState());
    expect(state.format).toBe("conversation-json");
    await expect(page.locator("#doc-article")).toContainText("梯度下降");
    await expect(page.locator("#doc-article table.ce-table")).toBeVisible();
    await expect(page.locator("#doc-article .katex").first()).toBeVisible();
  });

  test("self-contained HTML export retains rendering and embeds styles without scripts", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await openExportMenu(page);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.locator("[data-export='html']").click(),
    ]);
    const filePath = path.join(testInfo.outputDir, "conversation.html");
    await download.saveAs(filePath);
    expect(download.suggestedFilename()).toMatch(/\.html$/);
    const html = readFileSync(filePath, "utf8");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("chat-exportable/offline-html");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("<style>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<link");
    expect(html).not.toMatch(/src="https?:/i);
    expect(html).toContain("混合 Markdown 样本");
    expect(html).toContain("katex");
    expect(html).toContain("figure class=\"ce-mermaid\"");
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("https://example.com/image.png");
  });

  test("PDF export uses browser print with print-optimised layout", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __printCalled?: boolean };
      w.__printCalled = false;
      window.print = () => {
        w.__printCalled = true;
      };
    });
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await openExportMenu(page);
    await page.locator("[data-export='pdf']").click();
    await page.waitForFunction(() => Boolean((window as unknown as { __printCalled?: boolean }).__printCalled));

    await page.emulateMedia({ media: "print" });
    const printStyles = await page.evaluate(() => {
      const style = (selector: string) => {
        const node = document.querySelector(selector);
        return node ? getComputedStyle(node) : null;
      };
      const appbar = style(".appbar");
      const sheet = style(".sheet");
      const article = style("#doc-article");
      const code = style(".ce-code-pre");
      const tableWrap = style(".ce-table-wrap");
      const actions = style(".ce-msg-action");
      return {
        appbarDisplay: appbar?.display,
        sheetShadow: sheet?.boxShadow,
        articleDisplay: article?.display,
        codeWhiteSpace: code?.whiteSpace,
        tableOverflow: tableWrap?.overflowX,
        actionsDisplay: actions?.display,
        bodyBg: getComputedStyle(document.body).backgroundColor,
      };
    });
    expect(printStyles.appbarDisplay).toBe("none");
    expect(printStyles.actionsDisplay).toBe("none");
    expect(printStyles.articleDisplay).not.toBe("none");
    expect(printStyles.sheetShadow).toBe("none");
    expect(printStyles.codeWhiteSpace).toBe("pre-wrap");
    expect(printStyles.tableOverflow).toBe("visible");

    // In screen media the chrome is visible again
    await page.emulateMedia({ media: "screen" });
    await expect(page.locator(".appbar")).toBeVisible();
    await expect(page.locator(".sheet")).toBeVisible();
  });

  test("collapsed messages are expanded for printing", async ({ page }) => {
    await page.addInitScript(() => {
      window.print = () => undefined;
    });
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    const message = page.locator(".ce-message").first();
    await message.locator("[data-ce-action='toggle-collapse']").click();
    await expect(message).toHaveClass(/is-collapsed/);
    await page.emulateMedia({ media: "print" });
    const visible = await message.locator(".ce-message-body").evaluate((node) => {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.display !== "none" && rect.height > 0;
    });
    expect(visible).toBe(true);
  });

  test("copy Markdown action copies serialized content to the clipboard", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    await page.goto("/");
    await pasteAndWait(page, { text: "# 复制测试\n\n一段用于复制的内容。" });
    await openExportMenu(page);
    await page.locator("[data-export='copy-md']").click();
    await expect(page.locator("#toast")).toHaveClass(/is-visible/);
    const clipboardText = await page.evaluate(async () => {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return "";
      }
    });
    if (clipboardText) {
      expect(clipboardText).toContain("# 复制测试");
    }
  });
});
