import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "screenshots");
const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/chat-exportable/`;
const FIXTURES = path.join(ROOT, "tests", "fixtures");

async function waitForServer(url, timeoutMs = 120000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function startPreview() {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawn(npm, ["run", "preview", "--", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
}

function stopPreview(child) {
  if (!child || child.killed) return;
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function paste(page, { html = "", text = "" }, minMessages = 1) {
  await page.evaluate(
    ({ htmlData, textData }) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: {
          getData: (type) =>
            type === "text/html" ? htmlData : type === "text/plain" ? textData : "",
        },
      });
      document.dispatchEvent(event);
    },
    { htmlData: html, textData: text },
  );
  await page.waitForFunction(
    (min) => {
      const article = document.getElementById("doc-article");
      const reading = document.getElementById("reading-view");
      if (!article || !reading || reading.hidden) return false;
      if (article.getAttribute("aria-busy") === "true") return false;
      if (article.dataset.ceRenderMs === undefined) return false;
      return article.querySelectorAll(".ce-message").length >= min;
    },
    minMessages,
    { timeout: 30000 },
  );
  const mermaid = page.locator("figure.ce-mermaid").first();
  if ((await page.locator("figure.ce-mermaid").count()) > 0) {
    await mermaid.waitFor({ state: "visible", timeout: 15000 });
    await page
      .waitForFunction(
        () => {
          const node = document.querySelector("figure.ce-mermaid");
          return node && node.getAttribute("data-ce-mermaid-state") !== "pending" && node.getAttribute("data-ce-mermaid-state") !== null;
        },
        { timeout: 45000 },
      )
      .catch(() => undefined);
  }
  await page.waitForTimeout(250);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const alreadyRunning = await waitForServer(BASE_URL, 1500).catch(() => false);
  const preview = alreadyRunning ? null : startPreview();
  process.on("exit", () => stopPreview(preview));
  if (!(await waitForServer(BASE_URL, 120000))) {
    throw new Error(`Preview server not ready at ${BASE_URL}`);
  }

  const chatgptHtml = await readFile(path.join(FIXTURES, "chatgpt-mixed.html"), "utf8");
  const browser = await chromium.launch();
  const shots = [];

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
    colorScheme: "light",
  });
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(OUT_DIR, "desktop-empty.png") });
  shots.push("desktop-empty.png");

  await paste(page, { html: chatgptHtml }, 3);
  await page.screenshot({ path: path.join(OUT_DIR, "desktop-reading.png") });
  shots.push("desktop-reading.png");

  await page.locator("#btn-info").click();
  await page.locator("[data-info-tab='diagnostics']").click();
  await page.locator("#inspector summary").click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT_DIR, "desktop-diagnostics.png") });
  shots.push("desktop-diagnostics.png");
  await page.locator("#info-dialog [data-close-dialog]").first().click();

  // Self-contained offline HTML export, opened from disk
  await page.locator("#btn-export").click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.locator("[data-export='html']").click(),
  ]);
  const exportPath = path.join(OUT_DIR, "..", "..", ".tmp-export-preview.html");
  const absoluteExport = path.resolve(exportPath);
  await download.saveAs(absoluteExport);
  const exportPage = await context.newPage();
  await exportPage.goto(pathToFileURL(absoluteExport).href);
  await exportPage.waitForTimeout(200);
  await exportPage.screenshot({ path: path.join(OUT_DIR, "export-offline.png") });
  shots.push("export-offline.png");
  await exportPage.close();
  await rm(absoluteExport, { force: true });
  await context.close();

  // Mobile viewport
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(BASE_URL, { waitUntil: "networkidle" });
  await mobilePage.screenshot({ path: path.join(OUT_DIR, "mobile-empty.png") });
  shots.push("mobile-empty.png");
  await paste(mobilePage, { html: chatgptHtml }, 3);
  await mobilePage.screenshot({ path: path.join(OUT_DIR, "mobile-reading.png") });
  shots.push("mobile-reading.png");
  await mobileContext.close();

  // Dark mode
  const darkContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
    colorScheme: "dark",
  });
  const darkPage = await darkContext.newPage();
  await darkPage.goto(BASE_URL, { waitUntil: "networkidle" });
  await paste(darkPage, { html: chatgptHtml }, 3);
  await darkPage.screenshot({ path: path.join(OUT_DIR, "dark-reading.png") });
  shots.push("dark-reading.png");
  await darkContext.close();

  await browser.close();
  stopPreview(preview);

  const meta = {
    capturedAt: new Date().toISOString(),
    environment: {
      browser: "Playwright Chromium (headless)",
      platform: `${os.platform()} ${os.arch()}`,
      cpus: os.cpus()[0]?.model ?? "unknown",
      node: process.version,
    },
    source: "Production build served by `vite preview` at /chat-exportable/",
    fixtures: "Synthetic fixtures in tests/fixtures (not real captured ChatGPT samples)",
    screenshots: shots,
  };
  await writeFile(path.join(OUT_DIR, "capture-meta.json"), JSON.stringify(meta, null, 2), "utf8");
  console.log(`Captured ${shots.length} screenshots to ${OUT_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
