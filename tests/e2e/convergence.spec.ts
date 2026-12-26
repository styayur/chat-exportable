import { createHash } from "node:crypto";
import { test, expect } from "@playwright/test";
import { pasteAndWait, readFixture } from "./helpers";
const text = "Day\tStalls\nTue\t7\nSun\t6";
test("full-width portrait, landscape keyboard height, source hash and repeated recovery", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("./");
  await pasteAndWait(page, { text });
  const grid = page.locator("#doc-article .ce-space-grid");
  const digest = createHash("sha256")
    .update(JSON.stringify(["", text]))
    .digest("hex");
  const review = async () => {
    await page.locator("#btn-info").click();
    await page.locator("#info-tab-diagnostics").click();
    return page.locator("#adaptive-review");
  };
  const action = async (name: RegExp, count: number) => {
    const panel = await review();
    await expect(panel).toContainText(/候选行|Proposed rows/);
    await panel.getByRole("button", { name }).press("Enter");
    await expect(grid).toHaveCount(count);
  };
  await action(/使用原文|Use original/, 0);
  await action(/重新恢复|Reconstruct/, 1);
  await action(/撤销恢复|Undo recovery/, 0);
  await action(/撤销恢复|Undo recovery/, 1);
  await page.locator("#tab-raw").click();
  await expect(page.locator("#raw-digest")).toContainText(digest);
  expect(await page.locator("#raw-text").textContent()).toBe(text);
  await page.locator("#tab-edit").click();
  for (const [width, height] of [
    [320, 640],
    [812, 375],
    [390, 344],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator("#edit-input").focus();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    expect((await page.locator(".sheet").boundingBox())?.width).toBeGreaterThanOrEqual(width - 1);
    await expect(page.locator("#edit-input")).toBeInViewport();
  }
});
test("a product trial requires an explicit one-import opt-in", async ({ page }) => {
  const html = JSON.parse(readFixture("../cfb/held-out-v6.json")).html;
  await page.goto("./");
  await pasteAndWait(page, { html });
  await expect(page.locator(".ce-hypothesis")).toHaveCount(0);
  await page.locator("#btn-info").click();
  await page.locator("#info-tab-about").click();
  await page.locator("#product-trial").check();
  await page.keyboard.press("Escape");
  await pasteAndWait(page, { html });
  await expect(page.locator(".ce-hypothesis")).toHaveCount(1);
  await expect(page.locator("#product-trial")).not.toBeChecked();
  await pasteAndWait(page, { html });
  await expect(page.locator(".ce-hypothesis")).toHaveCount(0);
});
