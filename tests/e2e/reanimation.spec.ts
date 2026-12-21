import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { openExportMenu, pasteAndWait, readFixture } from "./helpers";
test("CFB2 · archive and interactive files preserve the current state offline", async ({
  page,
  context,
}, info) => {
  await page.goto("/");
  await pasteAndWait(page, { text: readFixture("reanimation.md") });
  const slider = page.locator(".ce-interaction input");
  await expect(slider).toHaveValue("0");
  await slider.press("End");
  const status = page.locator(".ce-interaction [aria-live]");
  await expect(status).toContainText("a = 2.884499");
  await expect(status).toContainText("V = 24");
  for (const kind of ["json", "markdown", "html", "interactive"]) {
    await openExportMenu(page);
    const pending = page.waitForEvent("download");
    await page.click('[data-export="' + kind + '"]');
    const file = info.outputPath(kind + ".html");
    await (await pending).saveAs(file);
    const content = readFileSync(file, "utf8");
    if (kind === "json") {
      expect(
        JSON.parse(content).conversation.messages[0].blocks.find(
          (b: { interaction?: unknown }) => b.interaction,
        ).interaction.controls[0].value,
      ).toBe(1);
      continue;
    }
    if (kind === "markdown") {
      expect(content).toContain("2.884499");
      continue;
    }
    const live = kind === "interactive";
    expect(content).not.toContain("unsafe-eval");
    expect(content.match(/<script\b/g)?.length ?? 0).toBe(live ? 1 : 0);
    await context.setOffline(true);
    const p = await context.newPage(),
      requests: string[] = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await p.goto(pathToFileURL(file).href);
    await expect(p.locator(".ce-interaction")).toContainText("a = 2.884499");
    if (live) {
      const input = p.locator(".ce-interaction input");
      await expect(input).toHaveValue("1");
      const before = await p.locator(".ce-interaction polyline").first().getAttribute("points");
      await input.press("Home");
      await expect(p.locator(".ce-interaction")).toContainText("a = 2 · b = 3 · c = 4");
      await expect(p.locator(".ce-interaction polyline").first()).not.toHaveAttribute(
        "points",
        before!,
      );
      await input.press("ArrowRight");
      await expect(input).toHaveValue("0.01");
      await p.click(".ce-interaction button");
      await expect(input).toHaveValue("0");
    } else await expect(p.locator("input,script")).toHaveCount(0);
    expect(requests).toEqual([]);
    await p.close();
    await context.setOffline(false);
  }
});
test("persistent navigation and mobile drawer handle duplicate titles", async ({ page }) => {
  await page.goto("/");
  await pasteAndWait(page, {
    text: ("# One\n\n## Duplicate\n\n" + "text ".repeat(500) + "\n\n").repeat(8),
  });
  const side = page.locator("#toc-sidebar");
  await expect(side).toBeVisible();
  await page.locator(".toc-link").nth(5).click();
  await expect(page.locator(".toc-link").nth(5)).toHaveAttribute("aria-current", "location");
  await page.setViewportSize({ width: 390, height: 820 });
  await expect(side).toBeHidden();
  await page.locator("#btn-toc").click();
  await expect(page.locator("#toc-dialog")).toBeVisible();
  await page.locator(".toc-link").nth(1).click();
  await expect(page.locator("#toc-dialog")).toBeHidden();
  await expect(page.locator("#ce-h-2")).toBeFocused();
  await page.locator("#btn-toc").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#toc-dialog")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("I2 text stays inert through export and offline replay", async ({ page, context }, info) => {
  const payload = '</script><img src="https://bad.invalid/track" onerror="window.bad=1">';
  const model = {
    version: 1,
    evidence: "Synthetic test",
    loss: payload,
    outputs: [],
    controls: [{ kind: "switch", id: "power", min: 0, max: 1, step: 1, value: 0, initial: 0 }],
    samples: [
      { at: 0, text: "off" },
      { at: 1, text: payload },
    ],
  };
  const requests: string[] = [];
  context.on("request", (r) => {
    if (r.url().includes("bad.invalid")) requests.push(r.url());
  });
  await page.goto("/");
  await pasteAndWait(page, { text: "~~~ce-interaction\n" + JSON.stringify(model) + "\n~~~" });
  await openExportMenu(page);
  const event = page.waitForEvent("download");
  await page.click('[data-export="interactive"]');
  const file = info.outputPath("replay.html");
  await (await event).saveAs(file);
  await context.setOffline(true);
  const p = await context.newPage();
  await p.goto(pathToFileURL(file).href);
  await expect(p.locator("script")).toHaveCount(1);
  await expect(p.locator("img,[onerror]")).toHaveCount(0);
  const status = p.locator(".ce-interaction [aria-live]");
  await expect(status).toContainText("off");
  await p.getByRole("switch").click();
  await expect(status).toContainText(payload);
  await expect(p.locator("img,[onerror]")).toHaveCount(0);
  expect(requests).toEqual([]);
});
