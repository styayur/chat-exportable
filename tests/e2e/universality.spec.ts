import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pasteAndWait, openExportMenu } from "./helpers";

test("composition commits once, incremental rendering preserves siblings, latest edit wins", async ({
  page,
}) => {
  await page.goto("/");
  await pasteAndWait(page, { text: "# Intro\n\nOriginal\n\n## Chapter\n\nOther" });
  await page.click("#tab-edit");
  const input = page.locator("#edit-input");
  const article = page.locator("#doc-article");
  const sibling = await article.locator(".ce-p").last().elementHandle();
  // Firefox's Playwright fill synthesizes a separate complete IME session.
  // Drive a single composition and include the intermediate composing input.
  await input.focus();
  await input.dispatchEvent("compositionstart");
  const compose = async (text: string) =>
    input.evaluate(async (node: HTMLTextAreaElement, text) => {
      node.value = "# Intro\n\n" + text + "\n\n## Chapter\n\nOther";
      node.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          isComposing: true,
          data: text,
          inputType: "insertCompositionText",
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 70));
    }, text);
  await compose("拼");
  await expect(article).toContainText("Original");
  await compose("拼音");
  await expect(article).toContainText("Original");
  await input.dispatchEvent("compositionend");
  await expect(article).toContainText("拼音");
  await expect(article).toHaveAttribute("data-ce-update", "local");
  expect(await sibling?.evaluate((node) => node.isConnected)).toBe(true);
  await input.press("Control+z");
  await expect(article).toContainText("Original");
  await input.fill("# Outdated\n\n~~~js\nlet a\n~~~");
  await input.fill("# Latest\n\n$$\nx^2\n$$");
  await expect(article.locator(".katex")).toHaveCount(1);
  await expect(article).toHaveAttribute("data-ce-update", "full");
  await expect(article.locator(".ce-heading")).toHaveText("Latest");
});
test("paged input preserves unseen text through navigation, edit, undo and export", async ({
  page,
}, info) => {
  await page.goto("/");
  const text = "# Start\n\n" + ("Long prose ".repeat(100) + "\n\n").repeat(105) + "## End";
  await pasteAndWait(page, { text });
  await page.click("#tab-edit");
  const area = page.locator("#edit-input");
  await expect(page.locator("#edit-pages")).toBeVisible();
  await area.fill((await area.inputValue()).replace("Start", "Updated"));
  await page.click("#edit-next");
  await page.click("#edit-all");
  await expect(area).toHaveValue(text.replace("Start", "Updated"));
  await page.click("#edit-undo");
  await expect(area).toHaveValue(text);
  await page.click("#edit-redo");
  await openExportMenu(page);
  const pending = page.waitForEvent("download");
  await page.click("[data-export=json]");
  const path = info.outputPath("paged.json");
  await (await pending).saveAs(path);
  const doc = JSON.parse(readFileSync(path, "utf8")).conversation;
  expect(doc.title).toBe("Updated");
  expect(doc.messages[0].blocks.at(-1).children[0].value).toBe("End");
  expect(doc.messages[0].blocks.length).toBe(107);
  expect(doc.identity.version).toBe(1);
});
