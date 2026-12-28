import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  dispatchPaste,
  openMoreMenu,
  pasteAndWait,
  pasteTextViaManualDialog,
  readFixture,
  waitForMermaid,
  waitForRendered,
} from "./helpers";

test.describe("boot and paste flows", () => {
  test("boots into the minimal empty state without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("/");
    await expect(page.locator("#empty-view")).toBeVisible();
    await expect(page.locator("#reading-view")).toBeHidden();
    await expect(page.locator(".brand-name")).toHaveText("chat-exportable");
    await expect(page.locator("#btn-paste")).toBeVisible();
    await expect(page.locator("#btn-info")).toBeVisible();
    await expect(page.locator("#btn-export")).toBeHidden();
    await expect(page).toHaveTitle("chat-exportable");
    expect(errors).toEqual([]);
  });

  test("pastes the synthetic Markdown sample and renders a reading document", async ({ page }) => {
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await expect(page.locator("#doc-title")).toHaveText("混合 Markdown 样本");
    await expect(page.locator("#doc-article .ce-message")).toHaveCount(1);
    await expect(page.locator("#doc-article .ce-heading").first()).toBeVisible();
    await expect(page.locator("#doc-article table.ce-table")).toBeVisible();
    await expect(page.locator("#doc-article .katex").first()).toBeVisible();
    await expect(page.locator("#doc-article img.ce-img")).toHaveCount(1);
    await expect(page.locator("#doc-article .ce-image--external")).toBeVisible();
    await expect(page.locator("#doc-article .ce-image--external img")).toHaveCount(0);
    await expect(page.locator("#doc-article .ce-attachment-missing")).toContainText("notes.txt");
    await expect(page.locator("#doc-article .ce-task-mark")).toHaveCount(2);
    await expect(page.locator("#doc-article a[href='https://example.com/']")).toHaveAttribute(
      "rel",
      /noopener/,
    );
    await expect(page.locator("#btn-toc")).toBeVisible();
    await expect(page.locator("#btn-export")).toBeVisible();
    const state = await page.evaluate(() => window.__chatExportable.getState());
    expect(state.hasConversation).toBe(true);
    expect(state.format).toBe("markdown");
    expect(state.mathRendered).toBeGreaterThanOrEqual(2);
    const pwned = await page.evaluate(() => (window as unknown as { __mdPwned?: boolean }).__mdPwned);
    expect(pwned).toBeUndefined();
    await waitForMermaid(page);
    await expect(page.locator("figure.ce-mermaid svg")).toBeVisible();
  });

  test("pastes synthetic ChatGPT clipboard HTML and preserves multi-turn structure", async ({ page }) => {
    await page.goto("/");
    await pasteAndWait(page, { html: readFixture("chatgpt-mixed.html") }, 3);
    await expect(page.locator("#doc-article .ce-message")).toHaveCount(3);
    const roles = await page.locator("#doc-article .ce-message-role").allTextContents();
    expect(roles).toHaveLength(3);
    expect(roles[0].toLowerCase()).toMatch(/you|user|用户/);
    await expect(page.locator("table.ce-table td[rowspan='2']")).toHaveCount(1);
    await expect(page.locator(".ce-attachment-missing")).toContainText("report.pdf");
    await expect(page.locator(".ce-image--blocked")).toHaveCount(1);
    await expect(page.locator(".ce-image--external img")).toHaveCount(0);
    await expect(page.locator(".ce-math-display .katex")).toBeVisible();
    expect(await page.locator(".ce-math-display .katex-display").count()).toBeGreaterThanOrEqual(1);
    const state = await page.evaluate(() => window.__chatExportable.getState());
    expect(state.format).toBe("html-chatgpt");
    const pwned = await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned);
    expect(pwned).toBeUndefined();
    await waitForMermaid(page);
    await expect(page.locator("figure.ce-mermaid svg")).toBeVisible();
  });

  test("manual paste dialog loads plain dialogue and respects role order", async ({ page }) => {
    await page.goto("/");
    await pasteTextViaManualDialog(page, readFixture("dialogue-zh.txt"));
    await expect(page.locator("#paste-dialog")).not.toBeVisible();
    const messages = page.locator("#doc-article .ce-message");
    await expect(messages.first()).toBeVisible();
    const count = await messages.count();
    expect(count).toBeGreaterThanOrEqual(3);
    await expect(page.locator("#doc-article .ce-message--user").first()).toBeVisible();
    await expect(page.locator("#doc-article .ce-message--assistant").first()).toBeVisible();
  });

  test("re-paste replaces the current document and clear returns to empty state", async ({ page }) => {
    await page.goto("/");
    await pasteAndWait(page, { text: "# 第一份文档\n\n第一份内容" });
    await expect(page.locator("#doc-title")).toHaveText("第一份文档");
    await dispatchPaste(page, { text: "# 第二份文档\n\n第二份内容" });
    await expect(page.locator("#doc-title")).toHaveText("第二份文档");
    await expect(page.locator("#doc-article")).toContainText("第二份内容");
    await expect(page.locator("#doc-article")).not.toContainText("第一份内容");

    await openMoreMenu(page);
    await page.locator("[data-more='clear']").click();
    await expect(page.locator("#confirm-dialog")).toBeVisible();
    await page.locator("#confirm-ok").click();
    await expect(page.locator("#empty-view")).toBeVisible();
    await expect(page.locator("#reading-view")).toBeHidden();
    await expect(page.locator("#btn-export")).toBeHidden();
  });
});

test.describe("reading tools", () => {
  test("TOC, search, collapse, raw view, IR and diagnostics work", async ({ page }) => {
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);

    await expect(page.locator("#toc-sidebar")).toBeVisible();
    await page.locator("#btn-toc").click();
    await expect(page.locator("#toc-sidebar")).toBeHidden();
    await page.locator("#btn-toc").click();
    await expect(page.locator("#toc-sidebar")).toBeVisible();
    const tocLinks = page.locator("#toc-list .toc-link");
    expect(await tocLinks.count()).toBeGreaterThanOrEqual(2);
    await tocLinks.nth(1).click();
    await expect(page.locator("#toc-sidebar")).toBeVisible();
    await expect(page.locator(".ce-heading").nth(1)).toBeFocused();
    await expect(page.locator("#toc-dialog")).not.toBeVisible();
    expect(await page.locator("#doc-article .ce-heading").count()).toBeGreaterThanOrEqual(2);

    // Search (Ctrl+F), Chinese query, navigation and close
    await page.keyboard.press(process.platform === "darwin" ? "Meta+f" : "Control+f");
    await expect(page.locator("#search-bar")).toBeVisible();
    await page.locator("#search-input").fill("任务");
    await expect(page.locator(".ce-search-hit").first()).toBeVisible();
    await expect(page.locator(".ce-search-hit.is-current")).toHaveCount(1);
    const countText = await page.locator("#search-count").textContent();
    expect(countText ?? "").not.toBe("");
    await page.locator("#search-next").click();
    await page.locator("#search-prev").click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#search-bar")).toBeHidden();
    await expect(page.locator(".ce-search-hit")).toHaveCount(0);

    // Collapse and copy message
    const message = page.locator(".ce-message").first();
    const toggle = message.locator("[data-ce-action='toggle-collapse']");
    await toggle.click();
    await expect(message).toHaveClass(/is-collapsed/);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(message).not.toHaveClass(/is-collapsed/);
    await message.locator("[data-ce-action='copy-message']").click();
    await expect(page.locator("#toast")).toHaveClass(/is-visible/);

    // Raw view tab
    await page.locator("#tab-raw").click();
    await expect(page.locator("#raw-pane")).toBeVisible();
    await expect(page.locator("#raw-text")).toContainText("混合 Markdown 样本");
    await expect(page.locator("#raw-tab-html")).toBeDisabled();
    await page.locator("#tab-rendered").click();
    await expect(page.locator("#render-pane")).toBeVisible();

    // IR dialog
    await openMoreMenu(page);
    await page.locator("[data-more='ir']").click();
    await expect(page.locator("#ir-dialog")).toBeVisible();
    const irText = (await page.locator("#ir-pre").textContent()) ?? "";
    expect(irText).toContain("chat-exportable/conversation");
    expect(JSON.parse(irText).schemaVersion).toBe(1);
    await page.locator("#ir-dialog [data-close-dialog]").first().click();
    await expect(page.locator("#ir-dialog")).not.toBeVisible();

    // Diagnostics dialog
    await page.locator("#btn-info").click();
    await expect(page.locator("#info-dialog")).toBeVisible();
    await page.locator("[data-info-tab='diagnostics']").click();
    await expect(page.locator("#diagnostics-content")).toBeVisible();
    await expect(page.locator("#diag-grid")).toContainText("markdown");
    await page.locator("#info-dialog [data-close-dialog]").first().click();
  });

  test("local sessions can be saved, restored and deleted", async ({ page }) => {
    await page.goto("/");
    await pasteAndWait(page, { text: "# 会话保存测试\n\n需要保存在本地的一段内容。" });
    await openMoreMenu(page);
    await page.locator("[data-more='save']").click();
    await expect(page.locator("#toast")).toHaveClass(/is-visible/);

    await page.reload();
    await expect(page.locator("#empty-view")).toBeVisible();
  await page.locator("#btn-info").click();
    const emptySessions = page.locator("#btn-empty-sessions");
    await expect(emptySessions).toBeVisible();
    await expect(emptySessions).toContainText("1");
    await emptySessions.click();
    await expect(page.locator("#sessions-dialog")).toBeVisible();
    await expect(page.locator(".session-item")).toHaveCount(1);
    await page.locator("[data-session-action='open']").click();
    await expect(page.locator("#sessions-dialog")).not.toBeVisible();
    await waitForRendered(page);
    await expect(page.locator("#doc-title")).toHaveText("会话保存测试");
    await expect(page.locator("#doc-article")).toContainText("需要保存在本地的一段内容。");
    await expect(page.locator("#raw-html")).toHaveText(/.+/);

    await openMoreMenu(page);
    await page.locator("[data-more='sessions']").click();
    await page.locator("[data-session-action='delete']").click();
    await expect(page.locator("#confirm-dialog")).toBeVisible();
    await page.locator("#confirm-ok").click();
    await expect(page.locator(".session-item")).toHaveCount(0);
    await expect(page.locator("#sessions-empty")).toBeVisible();
  });

  test("switches between Chinese and English and persists the choice", async ({ page }) => {
    await page.goto("/");
    await page.locator("#btn-info").click();
    await page.locator("[data-info-tab='about']").click();
    await expect(page.locator("#build-revision")).toHaveText(/^[0-9a-f]{12}$/);
      await expect(page.locator("#build-revision")).toHaveAttribute("href", /\/tree\/[0-9a-f]{40}$/);
      await expect(page.locator("#info-panel-about a[href$='THIRD-PARTY.md']")).toBeVisible();
      await page.locator("[data-locale='en']").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#about-version-value")).toHaveText(JSON.parse(readFileSync("package.json","utf8")).version);
    await page.locator("[data-locale='zh']").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await page.locator("[data-locale='en']").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#btn-paste")).toHaveAccessibleName(/Paste/i);
    await page.locator("#btn-info").click();
    await page.locator("[data-info-tab='about']").click();
    await page.locator("[data-locale='zh']").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  });
});

test.describe("accessibility", () => {
  test("empty and reading states have no serious or critical axe violations", async ({ page }) => {
    await page.goto("/");
    const empty = await new AxeBuilder({ page }).analyze();
    const seriousEmpty = empty.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(seriousEmpty, JSON.stringify(seriousEmpty, null, 2)).toEqual([]);

    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    const reading = await new AxeBuilder({ page }).analyze();
    const seriousReading = reading.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(seriousReading, JSON.stringify(seriousReading, null, 2)).toEqual([]);
  });

  test("skip link and keyboard focus reach main controls", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
    await page.locator("#btn-info").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#info-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#info-dialog")).not.toBeVisible();
  });
});
