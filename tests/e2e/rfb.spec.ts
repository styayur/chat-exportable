import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openExportMenu, pasteAndWait } from "./helpers";

const cases: { id: string; html?: string; text?: string }[] = JSON.parse(
  readFileSync("tests/rfb/v1.json", "utf8"),
).cases;
const html =
  cases
    .filter((c) => c.html && c.id !== "research")
    .map((c) =>
      c.html
        ?.replace('data-message-author-role="assistant"', "")
        .replace('class="markdown"', "")
        .replace("data-dil-response", ""),
    )
    .join("") +
  '<p>Read more</p><cite>Coast Press+2</cite><cite><a href="https://example.org/study">Paper</a></cite>';

for (const [width, colorScheme, locale] of [
  [1366, "light", "en"],
  [720, "dark", "zh"],
  [375, "light", "zh"],
  [320, "dark", "en"],
] as const) {
  test("RFB v1 · " + width + " " + colorScheme + " " + locale, async ({ page }) => {
    const resources: string[] = [];
    page.on("request", (r) => {
      if (r.url().startsWith("https://")) resources.push(r.url());
    });
    await page.setViewportSize({ width, height: 820 });
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await page.locator("#btn-info").click();
    await page.locator("[data-info-tab=about]").click();
    await page.locator("[data-locale=" + locale + "]").click();
    await page.keyboard.press("Escape");
    await pasteAndWait(page, { html });
    const article = page.locator("#doc-article");
    const first = article.locator(".ce-space-card").first();
    await expect(first).toContainText("Apricot");
    await expect(first.locator(".ce-space-row > .ce-space-column")).toHaveCount(2);
    await expect(article.locator(".ce-reference")).toHaveCount(2);
    await expect(article.locator(".ce-reference a")).toHaveAttribute(
      "href",
      "https://example.org/study",
    );
    await expect(article).not.toContainText(/Link unavailable|不可恢复|未提供|INTERNAL/);
    const area = await article.locator(".ce-reference").first().boundingBox();
    expect(area?.height).toBeLessThan(58);
    const sizes = await article.evaluate((el) => [
      document.documentElement.scrollWidth - innerWidth,
      el.scrollWidth - el.clientWidth,
      ...Array.from(
        el.querySelectorAll(".ce-space-card,.ce-reference,.ce-space-flow"),
        (n) => n.scrollWidth - n.clientWidth,
      ),
    ]);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1);
    const arrow = article.locator(".ce-space-connector");
    const arrowBox = await arrow.boundingBox();
    const endBox = await article.getByText("Pick", { exact: true }).boundingBox();
    expect(arrowBox!.x + arrowBox!.width).toBeLessThanOrEqual(endBox!.x + 1);
    await page.locator("#btn-info").focus();
    await page.keyboard.press("Enter");
    await page.locator("#info-tab-diagnostics").click();
    const review = page.locator("#citation-review");
    await review.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(review.locator("li").first()).toContainText("0/3");
    await expect(review.locator("li").last()).toContainText("1/1");
    await expect(review.locator("summary")).toContainText(
      locale === "zh" ? "引用详情" : "Source details",
    );
    await page.keyboard.press("Escape");
    await page.emulateMedia({ media: "print" });
    await expect(article.locator(".ce-reference").first()).toBeVisible();
    await expect(article.locator(".ce-space-card")).toHaveCount(2);
    expect(resources).toEqual([]);
  });
}
test("RFB v1 · local DOCX download", async ({ page }, info) => {
  await page.goto("/");
  await pasteAndWait(page, { html });
  await openExportMenu(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-export=docx]").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.docx$/);
  const file = info.outputPath("export.docx");
  await download.saveAs(file);
  const data = readFileSync(file);
  expect(data.readUInt32LE(0)).toBe(0x04034b50);
  const text = data.toString();
  expect(text).toMatch(/North.*Apricot.*South.*Plum.*青瓷.*<w:tbl>/s);
  expect(text).toContain("https://example.org/study");
  expect(text).not.toMatch(/INTERNAL|Link unavailable|未提供|script:|<w:fld/);
});
