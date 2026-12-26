import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pasteAndWait } from "./helpers";
test("inspector is opt-in and exported fixtures contain no user strings", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#empty-view button:visible")).toHaveCount(1);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "private xyz");
    data.setData("text/html", "<h2>private xyz</h2><p>body</p>");
    data.setData("text/markdown", "secret-token");
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: data });
    document.dispatchEvent(e);
  });
  await expect(page.locator("#doc-article")).toContainText("private xyz");
  await page.click("#btn-info");
  await page.click("#info-tab-diagnostics");
  await page.click("#inspector summary");
  await page.selectOption("#inspect-mime", "text/markdown");
  await expect(page.locator("#inspect-raw")).toHaveText("secret-token");
  await page.click("#inspect-save");
  await page.click("#confirm-cancel");
  await page.click("#inspect-redact");
  const download = page.waitForEvent("download");
  await page.click("#confirm-ok");
  const file = await download;
  const path = await file.path();
  expect(path).toBeTruthy();
  const content = readFileSync(String(path), "utf8");
  expect(content).not.toMatch(/secret|private|xyz/);
  expect(JSON.parse(content).provenance).toBe("synthetic");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/secret|private|xyz/);
});
test("full cache downloads Mermaid before its first use", async ({ page, context }) => {
  await page.goto("/");
  await page.click("#btn-info");
  await page.click("#info-tab-about");
  await page.locator("#offline-all").click({ timeout: 45000 });
  await expect(page.locator("#offline-result")).toHaveText(/完整离线就绪|Fully offline ready/, {
    timeout: 60000,
  });
  await context.setOffline(true);
  await page.reload();
  await pasteAndWait(page, { text: "~~~mermaid\ngraph LR\n A-->B\n~~~" });
  await expect(page.locator(".ce-mermaid svg")).toBeVisible({ timeout: 20000 });
});
test("static chart, disclosure, safe diagram and ambiguous axes", async ({ page }) => {
  await page.goto("/");
  await pasteAndWait(page, {
    html: '<table data-chart="stacked"><tr><th>Area</th><th>A</th><th>B</th></tr><tr><td>North</td><td>6</td><td>4</td></tr></table><details><summary>Note</summary><p>Inside</p></details><svg viewBox="0 0 40 20"><circle cx="10" cy="10" r="5"/></svg><p>0ms10ms20ms</p>',
  });
  await expect(page.locator(".ce-segment")).toHaveCount(2);
  await expect(page.locator(".ce-segment").first()).toHaveAttribute("title", "A · 6");
  await expect(page.locator(".ce-diagram svg circle")).toHaveCount(1);
  await expect(page.locator(".ce-chart .ce-loss")).toHaveCount(0);
  await expect(page.locator(".ce-chart")).toHaveText("0ms10ms20ms");
  await page.locator("#btn-info").click();
  await page.locator("#info-tab-diagnostics").click();
  await expect(page.locator(".diag-code").filter({ hasText: "chart-partial" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("summary").first().click();
  await expect(page.locator("#doc-article details")).toHaveAttribute("open", "");
});
