import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { pasteAndWait, readFixture, openExportMenu } from "./helpers";

test("explicit structure, responsive branches, form state and both offline modes", async ({
  page,
}, info) => {
  await page.goto("/");
  const external: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(page.url()).origin)
      external.push(r.url());
  });
  await pasteAndWait(page, { html: readFixture("consonance.html") });
  const article = page.locator("#doc-article");
  await expect(article.locator(".ce-space-connector")).toHaveCount(5);
  await expect(article.locator(".ce-space-grid > .ce-space-card")).toHaveCount(2);
  await expect(article.locator("fieldset")).toHaveCount(2);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    expect(
      await article.evaluate((a) =>
        Math.max(document.documentElement.scrollWidth - innerWidth, a.scrollWidth - a.clientWidth),
      ),
    ).toBeLessThanOrEqual(1);
    const infoButton = page.locator("#btn-info");
    await expect(infoButton).toBeVisible();
    expect(await infoButton.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(
      width,
    );
    const cards = await article
      .locator(".ce-space-grid > .ce-space-card")
      .evaluateAll((items) => items.map((i) => i.getBoundingClientRect().top));
    if (width >= 768) expect(cards[0]).toEqual(cards[1]);
  }
  const axe = await new AxeBuilder({ page }).include("#doc-article").analyze();
  expect(
    axe.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => v.id),
  ).toEqual([]);
  const radio = article.getByRole("radio").last();
  const status = article.locator(".ce-component [role=status]");
  await article.locator(".ce-component button").first().click();
  await expect(status).toContainText("*");
  await radio.press("Space");
  await expect(radio).toBeChecked();
  await article.getByRole("checkbox").last().check();
  await article.locator(".ce-component button").first().click();
  await expect(status).toContainText(/Recorded locally|已在本地记录/);
  const files = new Map<string, string>();
  for (const mode of ["html", "interactive", "json", "markdown"]) {
    await openExportMenu(page);
    const download = page.waitForEvent("download");
    await page.locator('[data-export="' + mode + '"]').click();
    const path = join(
      info.outputDir,
      mode + (mode === "html" || mode === "interactive" ? ".html" : ".txt"),
    );
    await (await download).saveAs(path);
    files.set(mode, path);
  }
  const read = (key: string) => readFileSync(files.get(key) ?? "", "utf8");
  expect(
    JSON.parse(read("json")).conversation.messages[0].blocks.at(-1).interaction.submitted,
  ).toBe(true);
  expect(read("markdown")).toContain("两项");
  await page.context().setOffline(true);
  for (const mode of ["html", "interactive"]) {
    await page.goto(pathToFileURL(files.get(mode) ?? "").href);
    await expect(page.locator(".ce-space-card")).toHaveCount(7);
    await expect(page.locator("form,object,iframe,[onclick]")).toHaveCount(0);
    await expect(page.locator("script")).toHaveCount(mode === "html" ? 0 : 1);
    if (mode === "html") {
      await expect(page.locator("input")).toHaveCount(0);
      await expect(page.locator(".ce-component")).toContainText("☑ 两项");
    } else {
      await expect(page.getByRole("radio").last()).toBeChecked();
      await expect(page.getByRole("checkbox").last()).toBeChecked();
      await page.locator(".ce-component button").last().click();
      await expect(page.getByRole("radio").last()).not.toBeChecked();
      await expect(page.getByRole("checkbox").first()).toBeChecked();
      await expect(page.getByRole("checkbox").last()).not.toBeChecked();
    }
  }
  expect(external).toEqual([]);
});

test("component revisions, answer provenance and undo", async ({ page }) => {
  await page.goto("/");
  await pasteAndWait(page, { html: readFixture("consonance.html") });
  await page.click("#tab-edit");
  await page.click("#component-editor summary");
  const picker = page.locator("#component-fields > select");
  await picker.selectOption("n8");
  const text = page.locator("#component-fields input").first();
  await text.fill("Edited observation");
  const apply = page.locator("#component-fields button").first();
  await apply.click();
  await expect(page.locator(".ce-space-card").first()).toContainText("Edited observation");
  await page.click("#edit-undo");
  await expect(page.locator(".ce-space-card").first()).toContainText("多模态空间观测");
  await page.click("#edit-redo");
  await expect(page.locator(".ce-space-card").first()).toContainText("Edited observation");
  await picker.selectOption("n45");
  await page.locator("#component-fields input[type=radio]").last().check();
  await page
    .locator("#component-fields label")
    .filter({ hasText: /Explanation|解析/ })
    .first()
    .locator("input")
    .fill("Two branches");
  await apply.click();
  await page.click("#tab-rendered");
  await page.locator(".ce-component input[type=radio]").last().check();
  await page.locator(".ce-component button").first().click();
  await expect(page.locator(".ce-component [role=status]")).toContainText("1/1");
  await expect(page.locator(".ce-component [role=status]")).toContainText("Two branches");
});
