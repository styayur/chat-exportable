import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openExportMenu, pasteAndWait, readFixture } from "./helpers";

for (const width of [390, 1320]) {
  test("edit, compare, undo and export at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const text =
      "# Sample\n\n## 2025\n\n### ≈10,000\n\nA：-12.1%\n\nB：-14.7%\n\nC：-22.1%\n\n[Oxford Academic](https://example.org/paper)";
    await pasteAndWait(page, { text });
    await expect(page.locator(".toc-link")).toHaveCount(2);
    if (width > 1000) {
      await page.locator(".toc-fold").click();
      await expect(page.locator(".toc-link").last()).toBeHidden();
      await page.locator(".toc-fold").click();
    }
    await page.locator("#tab-rendered").focus();
    await page.keyboard.press("ArrowRight");
    const input = page.locator("#edit-input");
    await expect(input).toBeVisible();
    await input.fill(text.replace("Sample", "Changes"));
    await expect(page.locator(".toc-link").first()).toHaveText("Changes");
    if (width > 1000) await expect(page.locator("#render-pane")).toBeVisible();
    await page.locator("#edit-compare").click();
    await expect(page.locator("#edit-before")).toContainText("Sample");
    await page.locator("#edit-undo").click();
    await expect(input).toHaveValue(text);
    await page.locator("#edit-redo").click();
    await expect(input).toHaveValue(/Changes/);
    await page.locator("#tab-raw").click();
    await expect(page.locator("#raw-text")).toHaveText(text);
    await page.locator("#tab-rendered").click();
    await expect(page.locator(".ce-heading").first()).toHaveText("Changes");
    await expect(page.locator(".ce-observations")).toHaveCount(1);
    await expect(page.locator("#doc-article a[href='https://example.org/paper']")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.locator("#tab-edit").click();
    await input.fill(text.replace("Sample", "Final"));
    await openExportMenu(page);
    const pending = page.waitForEvent("download");
    await page.click("[data-export=json]");
    const path = info.outputPath("edit.json");
    await (await pending).saveAs(path);
    const doc = JSON.parse(readFileSync(path, "utf8")).conversation;
    expect(doc.title).toBe("Final");
    expect(doc.analysis.metrics[0].rows).toHaveLength(3);
    await page.locator("#edit-reset").click();
    await expect(input).toHaveValue(text);
  });
}
test("edits HTML through the safe adapter and preserves the snapshot", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("bad.invalid")) requests.push(r.url());
  });
  await page.goto("/");
  const html = '<h2>Safe</h2><cite><a href="https://example.org/p">Oxford Academic</a></cite>';
  await pasteAndWait(page, { html });
  await page.click("#tab-edit");
  const input = page.locator("#edit-input");
  await input.fill((await input.inputValue()).replace("Safe", "Edited"));
  await expect(page.locator(".ce-reference a")).toHaveCount(1);
  await expect(page.locator(".ce-heading")).toHaveText("Edited");
  await page.click("#edit-reset");
  await page.selectOption("#edit-mode", "html");
  await input.fill(
    '<h1 onclick="alert(1)">Result</h1><script>alert(2)</script><img src="https://bad.invalid/x" onerror="alert(3)"><a href="javascript:alert(4)">Unsafe</a>',
  );
  await page.click("#tab-rendered");
  await expect(page.locator(".ce-heading")).toHaveText("Result");
  await expect(
    page.locator("#doc-article :is(script,img,[onclick],[onerror],a[href^='javascript:'])"),
  ).toHaveCount(0);
  await page.click("#tab-raw");
  await page.click("#raw-tab-html");
  await expect(page.locator("#raw-html")).toHaveText(html);
  expect(requests).toEqual([]);
});
test("keeps the current interaction when changing the title", async ({ page }) => {
  await page.goto("/");
  const text = readFixture("reanimation.md");
  await pasteAndWait(page, { text });
  await page.locator(".ce-interaction input").press("End");
  await page.click("#tab-edit");
  await page.fill("#edit-input", text.replace("Fe₃C", "Edited"));
  await page.click("#tab-rendered");
  await expect(page.locator(".ce-interaction input")).toHaveValue("1");
});

test("revise a metric, inspect the warning and recover from empty input", async ({ page }) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "Speed: 5 ms\n\nCost: 7%" });
  await page.click("#tab-edit");
  const area = page.locator("#edit-input");
  await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 1));
  await page.click("#edit-revise");
  await page.locator("#edit-fields input").last().fill("≈12 ms");
  await page.click("#edit-fields button");
  await expect(area).toHaveValue(/≈12 ms/);
  await expect(page.locator("#doc-article")).toContainText("≈12 ms");
  await area.fill("");
  await expect(page.locator("#edit-status")).toHaveClass(/warning/);
  await page.click("#edit-undo");
  await page.click("#tab-rendered");
  await expect(page.locator("#doc-article")).toContainText("≈12 ms");
});
