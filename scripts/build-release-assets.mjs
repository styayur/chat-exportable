import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "release-assets");
const PORT = 4188;
const BASE_URL = `http://127.0.0.1:${PORT}/chat-exportable/`;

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

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
  });
}

async function sha256(filePath) {
  const data = await readFile(filePath);
  return createHash("sha256").update(data).digest("hex");
}

async function main() {
  const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  const version = pkg.version;
  const tag = process.env.GITHUB_REF_NAME || `v${version}`;
  if (tag !== `v${version}`) {
    throw new Error(`Tag ${tag} does not match package.json version ${version}`);
  }
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const alreadyRunning = await waitForServer(BASE_URL, 1200).catch(() => false);
  const preview = alreadyRunning ? null : startPreview();
  process.on("exit", () => stopPreview(preview));
  if (!(await waitForServer(BASE_URL, 120000))) {
    throw new Error(`Preview server not ready at ${BASE_URL}`);
  }

  const chatgptHtml = await readFile(path.join(ROOT, "tests", "fixtures", "chatgpt-mixed.html"), "utf8");
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.evaluate((htmlData) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type) => (type === "text/html" ? htmlData : "") },
    });
    document.dispatchEvent(event);
  }, chatgptHtml);
  await page.waitForFunction(
    () => {
      const article = document.getElementById("doc-article");
      const reading = document.getElementById("reading-view");
      if (!article || !reading || reading.hidden) return false;
      if (article.getAttribute("aria-busy") === "true") return false;
      return article.dataset.ceRenderMs !== undefined && article.querySelectorAll(".ce-message").length >= 3;
    },
    { timeout: 30000 },
  );
  await page
    .waitForFunction(
      () => {
        const figure = document.querySelector("figure.ce-mermaid");
        return figure && figure.getAttribute("data-ce-mermaid-state") === "ready";
      },
      { timeout: 45000 },
    )
    .catch(() => undefined);
  await page.locator("#btn-export").click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.locator("[data-export='html']").click(),
  ]);
  const sampleName = `chat-exportable-${version}-offline-sample.html`;
  const samplePath = path.join(OUT_DIR, sampleName);
  await download.saveAs(samplePath);
  await context.close();
  await browser.close();
  stopPreview(preview);

  const tarballName = `chat-exportable-${version}-dist.tar.gz`;
  const tarballPath = path.join(OUT_DIR, tarballName);
  await run("tar", ["-czf", tarballPath, "-C", path.join(ROOT, "dist"), "."]);

  const files = (await readdir(OUT_DIR)).filter((name) => name !== "SHA256SUMS.txt").sort();
  const lines = [];
  for (const name of files) {
    lines.push(`${await sha256(path.join(OUT_DIR, name))}  ${name}`);
  }
  await writeFile(path.join(OUT_DIR, "SHA256SUMS.txt"), `${lines.join("\n")}\n`, "utf8");
  console.log(`Release assets for ${tag}:`);
  for (const line of lines) console.log(`  ${line}`);
  console.log(`  SHA256SUMS.txt`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
