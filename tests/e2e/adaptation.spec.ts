import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { pasteAndWait } from "./helpers";
test("review reconstruction, restore one region, undo and locate by keyboard", async ({ page }) => {
  await page.goto("./");
  await pasteAndWait(page, { text: "Day\tStalls\nTue\t7\nSun\t6" });
  const grid = page.locator("#doc-article .ce-space-grid");
  await expect(grid).toHaveCount(1);
  const info = async () => {
    await page.locator("#btn-info").click();
    await page.locator("#info-tab-diagnostics").click();
  };
  await info();
  const panel = page.locator("#adaptive-review");
  await expect(panel).toContainText("GridCollapse");
  await expect(panel).toContainText("98%");
  const issues = await new AxeBuilder({ page }).include("#adaptive-review").analyze();
  expect(issues.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual(
    [],
  );
  await panel.getByRole("button", { name: /使用原文|Use original/ }).press("Enter");
  await expect(grid).toHaveCount(0);
  await info();
  await panel.getByRole("button", { name: /撤销恢复|Undo recovery/ }).press("Enter");
  await expect(grid).toHaveCount(1);
  await info();
  await panel.getByRole("button", { name: /定位|Locate/ }).click();
  await expect(page.locator("#ce-msg-body-1 > :first-child")).toBeFocused();
});
test("mobile explicit review does not create unseen edges", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./");
  await page.locator("#btn-info").click();
  await page.locator("#info-tab-about").click();
  await page.locator("#auto-recovery").uncheck();
  await page.keyboard.press("Escape");
  await pasteAndWait(page, { text: "A\tB\nC\tD\nE\tF" });
  await expect(page.locator("#doc-article .ce-space-grid")).toHaveCount(0);
  await page.locator("#btn-info").click();
  await page.locator("#info-tab-diagnostics").click();
  await page
    .locator("#adaptive-review")
    .getByRole("button", { name: /重新恢复|Reconstruct/ })
    .click();
  await expect(page.locator("#doc-article .ce-space-grid")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
