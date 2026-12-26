import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFixture, pasteAndWait, openExportMenu } from "./helpers";
import AxeBuilder from "@axe-core/playwright";

test("numeric card layout, keyboard, bounds and offline recalculation", async ({ page }, info) => {
  await page.goto("/");
  await pasteAndWait(page, { html: readFixture("fidelity.html") });
  const a = page.locator("#doc-article");
  await expect(a.locator(".ce-space-card")).toHaveCount(2);
  await expect(a.locator(".ce-share")).toHaveCount(2);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1080 });
    const metrics = await a.evaluate((root) => {
      const track = root.querySelector(".ce-share") as HTMLElement;
      const [l, r] = Array.from(root.querySelectorAll(".ce-spread > *"), (e) =>
        e.getBoundingClientRect(),
      );
      const cols = Array.from(root.querySelectorAll(".ce-space-grid > *"), (e) =>
        e.getBoundingClientRect(),
      );
      return {
        ratio:
          track.children[0].getBoundingClientRect().width / track.getBoundingClientRect().width,
        columns: cols[0].top === cols[1].top,
        spacing: l.right < r.left || l.bottom <= r.top,
        overflow: Math.max(
          root.scrollWidth - root.clientWidth,
          document.documentElement.scrollWidth - innerWidth,
        ),
      };
    });
    expect(metrics.ratio).toBeCloseTo(0.75, 2);
    expect(metrics.spacing).toBe(true);
    if (width >= 768) expect(metrics.columns).toBe(true);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
  }
  expect(
    (await new AxeBuilder({ page }).include("#doc-article").analyze()).violations
      .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
      .map((v) => v.id),
  ).toEqual([]);
  const n = page.getByRole("spinbutton", { name: "批次 (n)" }),
    k = page.getByRole("slider").first();
  const result = page.locator(".ce-results strong");
  await expect(result).toHaveText(["72", "108"]);
  await n.fill("0");
  await expect(n).toHaveAttribute("aria-invalid", "true");
  await k.press("ArrowRight");
  await expect(result).toHaveCount(0);
  await n.fill("10");
  await expect(result).toHaveText(["80", "120"]);
  const paths = [];
  for (const mode of ["html", "interactive"]) {
    await openExportMenu(page);
    const download = page.waitForEvent("download");
    await page.locator('[data-export="' + mode + '"]').click();
    const path = info.outputPath(mode + ".html");
    await (await download).saveAs(path);
    paths.push(pathToFileURL(path).href);
  }
  await page.context().setOffline(true);
  await page.goto(paths[0]);
  await expect(page.locator("script,input,iframe,object,form")).toHaveCount(0);
  await expect(result).toHaveText(["80", "120"]);
  await page.goto(paths[1]);
  await expect(page.locator("script[nonce]")).toHaveCount(1);
  await expect(n).toHaveValue("10");
  await page.getByRole("slider").last().press("ArrowRight");
  await expect(result).toHaveText(["80", "160"]);
  await page.locator(".ce-interaction button").click();
  await expect(result).toHaveText(["72", "108"]);
});
test("repairs an unbound numeric group and preserves the prior revision on bad checks", async ({
  page,
}) => {
  await page.goto("/");
  await pasteAndWait(page, {
    html: "<div class=card><input type=number value=3><span role=slider aria-valuemin=2 aria-valuemax=20 aria-valuenow=5></span></div>",
  });
  await expect(page.locator(".ce-interaction")).toContainText("I1");
  await page.click("#tab-edit");
  await page.click("#component-editor summary");
  const picker = page.locator("#component-fields > select");
  await picker.selectOption({ index: 1 });
  const area = page.locator(".ce-binding textarea");
  const decl = await area.inputValue();
  const apply = page.locator("#component-fields button").first();
  await area.fill(decl + "\ny=p1*p2\ncheck y=6");
  await apply.click();
  await expect(page.locator("#component-fields [role=alert]")).not.toBeEmpty();
  await area.fill(decl + "\ny=p1*p2 [kg]\ncheck y=15");
  await apply.click();
  await expect(page.locator(".ce-results strong")).toHaveText("15 kg");
  await page.click("#edit-undo");
  await expect(page.locator(".ce-interaction")).toContainText("I1");
  await page.click("#edit-redo");
  await expect(page.locator(".ce-results strong")).toHaveText("15 kg");
});
