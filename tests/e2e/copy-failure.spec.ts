import { expect, test } from "@playwright/test";
import { pasteAndWait } from "./helpers";

for (const [locale, width, message] of [
  ["zh-CN", 360, "复制失败。请检查剪贴板权限后重试。"],
  ["en-US", 1180, "Copy failed. Check clipboard permissions and try again."],
] as const) {
  test.describe(`clipboard permission at ${width}px`, () => {
    test.use({ locale, viewport: { width, height: 800 } });
    test("explains how to retry a failed copy", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
        });
        Object.defineProperty(document, "execCommand", { value: () => false });
      });
      await page.goto("/");
      await pasteAndWait(page, { text: "User: Sample\nAssistant: Hello" }, 1);
      await page.locator("#btn-export").press("Enter");
      await page.locator("[data-export=copy-md]").press("Enter");
      await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator("#doc-article")).toContainText("Hello");
    });
  });
}
