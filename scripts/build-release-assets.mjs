import { preview } from "vite";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = process.env.CE_RELEASE_REHEARSAL === "1"
  ? path.join(ROOT, "acceptance-tmp", "rehearsal")
  : path.join(ROOT, "release-assets");
const PORT = 4188;
const BASE_URL = `http://127.0.0.1:${PORT}/chat-exportable/`;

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
  const site = path.join(ROOT, "dist");
  const index = await readFile(path.join(site, "index.html"), "utf8");
  const source = index.match(/github\.com\/styayur\/chat-exportable\/tree\/([0-9a-f]{40})"/)?.[1];
  if (!source || !index.includes(`/archive/${source}.zip`) ||
      (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== source)) {
    throw new Error("Site source links do not match the release commit");
  }
  for (const file of ["LICENSE", "LICENSES/MIT.txt", "LICENSING.md", "licensing.json"]) {
    if (!(await readFile(path.join(site, file))).equals(await readFile(path.join(ROOT, file)))) {
      throw new Error(`Missing or modified legal file: ${file}`);
    }
  }
  if (!(await readFile(path.join(ROOT, "sdk-dist/LICENSE"))).equals(await readFile(path.join(ROOT, "LICENSES/MIT.txt")))) {
    throw new Error("SDK MIT notice mismatch");
  }
  for (const folder of ["dist", "sdk-dist"]) {
    const notices = await readFile(path.join(ROOT, folder, "THIRD-PARTY.md"), "utf8");
    if (!notices.includes("remark-math") || !notices.includes("Junyoung Choi")) {
      throw new Error(`Incomplete package notices in ${folder}`);
    }
  }
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const server = await preview({ preview: { port: PORT, host: "127.0.0.1", strictPort: true } });
  const chatgptHtml = await readFile(
    path.join(ROOT, "tests", "fixtures", "chatgpt-mixed.html"),
    "utf8",
  );
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
  });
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
      return (
        article.dataset.ceRenderMs !== undefined &&
        article.querySelectorAll(".ce-message").length >= 3
      );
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
  const text = await readFile(path.join(ROOT, "tests/fixtures/reanimation.md"), "utf8");
  await page.evaluate((text) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type) => (type === "text/plain" ? text : "") },
    });
    document.dispatchEvent(event);
  }, text);
  await page.waitForSelector(".ce-interaction input");
  await page.click("#btn-export");
  const interactive = page.waitForEvent("download");
  await page.click('[data-export="interactive"]');
  await (await interactive).saveAs(
    path.join(OUT_DIR, "chat-exportable-" + version + "-interactive-sample.html"),
  );
  await context.close();
  await browser.close();
  server.httpServer.close();

  const tarballName = `chat-exportable-${version}-dist.tar.gz`;
  const tarballPath = path.join(OUT_DIR, tarballName);
  await run("tar", ["-czf", tarballPath, "-C", path.join(ROOT, "dist"), "."]);

  await writeFile(
    path.join(OUT_DIR, "chat-exportable-" + version + "-editable-sample.md"),
    await readFile(path.join(ROOT, "tests/fixtures/empiria.md")),
  );
  await run("tar", [
    "-czf",
    path.join(OUT_DIR, "chat-exportable-" + version + "-sdk-cli.tar.gz"),
    "-C",
    path.join(ROOT, "sdk-dist"),
    ".",
  ]);
  const { parse, exportHTML, exportJSON, exportDOCX, exportCEA, importCEA } = await import("../sdk-dist/node.mjs");
  const layout = parse({
    html: await readFile("tests/fixtures/consonance.html", "utf8"),
    text: "",
  });
  const asset = (name, data) =>
    writeFile(path.join(OUT_DIR, "chat-exportable-" + version + "-" + name), data);
  const panel=JSON.parse(await readFile("tests/rfb/v1.json","utf8"));
  if(panel.provenance!=="synthetic" || panel.capturedAt!==null) throw Error("Expected synthetic panel");
  await asset("reading.docx", exportDOCX(parse({html:panel.cases[0].html,text:""})));
  await asset("rfb-v1.json",await readFile("docs/rfb-v1.json"));
  await asset("cea-v1.schema.json", await readFile("docs/cea-v1.schema.json"));
  const base = "https://github.com/styayur/chat-exportable/blob/" + tag + "/docs/";
  for (const name of ["cea.md", "interoperability.md", "sdk.md"]) {
    const source = await readFile("docs/" + name, "utf8");
    await asset(name, source.replace(/\]\((?!https?:)([^)]+)\)/g, (_, target) =>
      "](" + new URL(target, base).href + ")"));
  }
  const cea=await exportCEA(layout,{includeOriginal:true});
  await importCEA(cea);
  await asset("sample.cea",cea);
  await asset("layout.json", exportJSON(layout));
  await asset("quiz.html", (await exportHTML(layout, { interactive: true, locale: "zh" })).html);
  await asset("layout.html", (await exportHTML(layout, { locale: "zh" })).html);
  await asset("cfb-v5.json", await readFile("docs/cfb-v5.json"));
  const fidelity = parse({
    html: await readFile("tests/fixtures/fidelity.html", "utf8"),
    text: "",
  });
  await asset(
    "fidelity.html",
    (await exportHTML(fidelity, { interactive: true, locale: "zh" })).html,
  );
  await asset("cfb-v6.json", await readFile("docs/cfb-v6.json"));
  const performance = await readFile("docs/performance-" + tag + ".json");
  if (JSON.parse(performance.toString()).version !== version) throw Error("Performance report version");
  await asset("performance.json", performance);
  await asset("cfb-v7-blind.json", await readFile("docs/cfb-v7-blind.json"));
  await asset("cfb-v7.json", await readFile("docs/cfb-v7.json"));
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
