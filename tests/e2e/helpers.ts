import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const FIXTURE_DIR = path.resolve(process.cwd(), "tests", "fixtures");

export function readFixture(name: string): string {
  return readFileSync(path.join(FIXTURE_DIR, name), "utf8");
}

export interface PastePayload {
  html?: string;
  text?: string;
}

export async function dispatchPaste(page: Page, payload: PastePayload): Promise<void> {
  const html = payload.html ?? "";
  const text = payload.text ?? "";
  await page.evaluate(
    ({ htmlData, textData }) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: {
          getData: (type: string) =>
            type === "text/html" ? htmlData : type === "text/plain" ? textData : "",
        },
      });
      document.dispatchEvent(event);
    },
    { htmlData: html, textData: text },
  );
}

export async function waitForRendered(page: Page, minMessages = 1): Promise<void> {
  await page.waitForFunction(
    (min) => {
      const article = document.getElementById("doc-article");
      const reading = document.getElementById("reading-view");
      if (!article || !reading || reading.hidden) return false;
      if (article.getAttribute("aria-busy") === "true") return false;
      if (article.dataset.ceRenderMs === undefined) return false;
      if (article.querySelectorAll(".ce-message").length < min) return false;
      const hook = (window as unknown as { __chatExportable?: { getState?: () => { hasConversation?: boolean } } })
        .__chatExportable;
      return Boolean(hook?.getState?.().hasConversation);
    },
    minMessages,
    { timeout: 30000 },
  );
}

export async function pasteAndWait(page: Page, payload: PastePayload, minMessages = 1): Promise<void> {
  await dispatchPaste(page, payload);
  await waitForRendered(page, minMessages);
}

export async function pasteTextViaManualDialog(page: Page, text: string): Promise<void> {
  await page.locator("#btn-info").click();
  await page.locator("#btn-empty-manual").click();
  await expect(page.locator("#paste-dialog")).toBeVisible();
  await page.locator("#paste-textarea").fill(text);
  await page.locator("#paste-load").click();
  await waitForRendered(page);
}

export async function openExportMenu(page: Page): Promise<void> {
  await page.locator("#btn-export").click();
  await expect(page.locator("#export-menu")).toBeVisible();
}

export async function openMoreMenu(page: Page): Promise<void> {
  await page.locator("#btn-more").click();
  await expect(page.locator("#more-menu")).toBeVisible();
}

export async function waitForMermaid(page: Page): Promise<void> {
  const figure = page.locator("figure.ce-mermaid").first();
  await expect(figure).toHaveAttribute("data-ce-mermaid-state", /ready|error/, { timeout: 45000 });
}
