import { expect, test } from "@playwright/test";
import { pasteAndWait, readFixture, waitForMermaid } from "./helpers";

test.describe("PWA offline", () => {
  test("service worker becomes ready and the app boots offline with cached assets", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await expect(page.locator("#empty-view")).toBeVisible();
    const ready = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 25000));
      const registration = await Promise.race([navigator.serviceWorker.ready, timeout]);
      return Boolean(registration);
    });
    expect(ready).toBe(true);
    await expect(page.locator("#status-text")).toContainText(/离线就绪|Offline ready/, { timeout: 25000 });

    // Load the heavy chunks once while online so they are cached, then go offline.
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await expect(page.locator("#doc-article .katex").first()).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator("#empty-view")).toBeVisible();
    await expect(page.locator(".brand-name")).toHaveText("chat-exportable");

    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await expect(page.locator("#doc-article .ce-heading").first()).toBeVisible();
    await expect(page.locator("#doc-article .katex").first()).toBeVisible();
    await expect(page.locator("figure.ce-mermaid svg")).toBeVisible();
    await expect(page.locator("#doc-article pre.shiki, #doc-article pre.ce-code-pre")).not.toHaveCount(0);
    await context.setOffline(false);
  });
});

test.describe("responsive and theme behaviour", () => {
  test("mobile viewport keeps layout single-column without horizontal page overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator("#empty-view")).toBeVisible();
    let overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await pasteAndWait(page, { html: readFixture("chatgpt-mixed.html") }, 3);
    await waitForMermaid(page);
    await expect(page.locator("#reading-view")).toBeVisible();
    await expect(page.locator("#btn-export")).toBeVisible();
    await expect(page.locator("table.ce-table")).toBeVisible();
    overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const tableScrollable = await page.locator(".ce-table-wrap").first().evaluate((node) => {
      const style = getComputedStyle(node);
      return style.overflowX === "auto" || style.overflowX === "scroll";
    });
    expect(tableScrollable).toBe(true);

    // Info dialog fits viewport with internal scrolling
    await page.locator("#btn-info").click();
    const dialogBox = await page.locator("#info-dialog .dialog-card").boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(dialogBox!.width).toBeLessThanOrEqual(390);
    await page.locator("#info-dialog [data-close-dialog]").first().click();
  });

  test("dark colour scheme switches tokens and keeps content legible", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const lightInk = await page.evaluate(() => getComputedStyle(document.body).color);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect
      .poll(async () => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .not.toBe(lightBg);
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const darkInk = await page.evaluate(() => getComputedStyle(document.body).color);
    expect(darkBg).not.toBe(lightBg);
    expect(darkInk).not.toBe(lightInk);
    await pasteAndWait(page, { text: "# 深色模式\n\n深色模式下的正文应当保持清晰可读。" });
    await expect(page.locator("#doc-article")).toBeVisible();
    const articleColor = await page.locator("#doc-article").evaluate((node) => getComputedStyle(node).color);
    expect(articleColor).not.toBe(darkBg);
  });

  test("rendering math, code, tables and Mermaid produces no console errors or CSP violations", async ({
    page,
  }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`pageerror: ${String(error)}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") problems.push(`console.error: ${msg.text()}`);
      if (/Content Security Policy/i.test(msg.text())) problems.push(`csp: ${msg.text()}`);
    });
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await expect(page.locator("figure.ce-mermaid svg")).toBeVisible();
    await expect(page.locator("#doc-article .katex").first()).toBeVisible();
    await expect(page.locator("#doc-article pre.shiki").first()).toBeVisible();
    await page.waitForTimeout(300);
    expect(problems).toEqual([]);
  });
});
