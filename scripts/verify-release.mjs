import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const REPO = "styayur/chat-exportable";
const tag = process.argv[2] || "v0.20.3";
const closure = ["v0.10.0-rc.1","v0.10.0","v0.10.1","v0.15.0","v0.20.0","v0.20.1","v0.20.2","v0.20.3"].includes(tag);
const API = `https://api.github.com/repos/${REPO}`;
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const HEADERS = {
  "User-Agent": "chat-exportable-verify-release",
  Accept: "application/vnd.github+json",
};

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

function headersFor(url) {
  if (TOKEN && url.startsWith(API)) {
    return { ...HEADERS, Authorization: `Bearer ${TOKEN}` };
  }
  return HEADERS;
}

async function fetchBuffer(url) {
  const response = await fetch(url, { headers: headersFor(url), redirect: "follow" });
  if (!response.ok) {
    throw new Error(`GET ${url} -> HTTP ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${code}`));
    });
  });
}

async function main() {
  console.log(`Verifying public GitHub release ${tag} in ${REPO}`);
  const release = JSON.parse(
    (await fetchBuffer(`${API}/releases/tags/${encodeURIComponent(tag)}`)).toString("utf8"),
  );
  console.log(`- Release name: ${release.name ?? release.tag_name}`);
  console.log(`- Published at: ${release.published_at}`);
  console.log(`- Draft: ${release.draft}, Prerelease: ${release.prerelease}`);
  const preview = tag.includes("-");
  if (release.draft || release.prerelease !== preview) fail("unexpected release status");

  const latest = JSON.parse((await fetchBuffer(`${API}/releases/latest`)).toString("utf8"));
  console.log(`- Latest release tag: ${latest.tag_name}`);
  const expectedLatest = process.env.CE_EXPECTED_LATEST || (preview ? "v0.9.1" : tag);
  if (latest.tag_name !== expectedLatest) fail("Unexpected Latest release " + latest.tag_name);
  const assets = release.assets ?? [];
  const assetNames = assets.map((asset) => asset.name);
  console.log(`- Assets (${assetNames.length}): ${assetNames.join(", ")}`);
  for (const required of ["SHA256SUMS.txt"]) {
    if (!assetNames.includes(required)) fail(`missing asset ${required}`);
  }
  if (closure || preview || ["v0.8.0", "v0.9.0", "v0.9.1"].includes(tag)) {
    for (const suffix of [
      "dist.tar.gz",
      "editable-sample.md",
      "interactive-sample.html",
      "offline-sample.html",
      "sdk-cli.tar.gz",
      ...(["v0.20.0","v0.20.1","v0.20.2","v0.20.3"].includes(tag)?["cea-v1.schema.json","cea.md","sample.cea","interoperability.md","sdk.md","reading.docx","rfb-v1.json"]:[]),
      ...(tag==="v0.15.0"?["cea-v1.schema.json","cea.md","sample.cea","workstation.md","technology-v0.15.md","sdk.md"]:[]),
      ...(["v0.10.1","v0.15.0"].includes(tag)?["reading.docx","rfb-v1.json"]:[]),
      ...(closure ? ["cfb-v7-blind.json"] : []),
      ...(closure || preview ? ["cfb-v7.json"] : []),
      ...(tag==="v0.10.0-beta.1" || tag==="v0.10.0-rc.1"?["preview.tar.gz"]:[]),
      ...(closure || preview || tag === "v0.9.1" ? ["fidelity.html", "cfb-v6.json"] : []),
      ...(closure || preview || ["v0.9.0", "v0.9.1"].includes(tag)
        ? ["layout.json", "layout.html", "quiz.html", "cfb-v5.json", "performance.json"]
        : []),
    ])
      if (!assetNames.includes("chat-exportable-" + tag.slice(1) + "-" + suffix))
        fail("missing " + suffix);
  }
  const tarball = assetNames.find((name) => name.endsWith("-dist.tar.gz"));
  const sample = assetNames.find((name) => name.endsWith("-offline-sample.html"));
  const interactive = assetNames.find((name) => name.endsWith("-interactive-sample.html"));
  if (["v0.6.0", "v0.7.0", "v0.8.0", "v0.9.0", "v0.9.1"].includes(tag) && !interactive)
    fail("missing interactive sample");
  if (!tarball) fail("missing dist tarball asset");
  if (!sample) fail("missing offline sample HTML asset");
  if (process.exitCode) return;

  const tempDir = await mkdtemp(
    path.join(process.env.CE_EVIDENCE_DIR || os.tmpdir(), "chat-exportable-verify-"),
  );
  console.log(`- Downloading assets to ${tempDir}`);
  try {
    for (const asset of assets) {
      if (!/^[\w.-]+$/.test(asset.name) || asset.name.startsWith("."))
        throw Error("Invalid asset name");
      const buffer = await fetchBuffer(asset.browser_download_url);
      await writeFile(path.join(tempDir, asset.name), buffer);
      console.log(`  downloaded ${asset.name} (${buffer.length} bytes)`);
    }

    // Verify SHA256SUMS for all listed files
    const sums = (await readFile(path.join(tempDir, "SHA256SUMS.txt"), "utf8"))
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    console.log(`- Verifying ${sums.length} checksums`);
    const required = new Set(assetNames.filter((name) => name !== "SHA256SUMS.txt"));
    for (const line of sums) {
      const match = /^([a-f0-9]{64})\s+(\S+)$/i.exec(line);
      if (!match) {
        fail(`malformed checksum line: ${line}`);
        continue;
      }
      const [, expected, name] = match;
      if (!required.delete(name)) throw Error("Unexpected checksum entry");
      const data = await readFile(path.join(tempDir, name));
      const actual = createHash("sha256").update(data).digest("hex");
      if (actual !== expected.toLowerCase()) fail(`checksum mismatch for ${name}`);
      else console.log(`  OK ${name}`);
    }
    if (process.exitCode) return;

    if (required.size) throw Error("Incomplete checksums");
    // Extract and inspect the built site tarball
    const extractDir = path.join(tempDir, "dist");
    await mkdir(extractDir, { recursive: true });
    await run(
      process.platform === "win32"
        ? path.join(process.env.SystemRoot, "System32", "tar.exe")
        : "tar",
      ["-xzf", path.join(tempDir, tarball), "-C", extractDir],
    );
    const distFiles = await readdir(extractDir);
    console.log(`- Extracted dist entries: ${distFiles.join(", ")}`);
    const indexPath = path.join(extractDir, "index.html");
    const indexHtml = await readFile(indexPath, "utf8");
    if (closure && !indexHtml.includes(tag.slice(1))) fail("version mismatch");
    if (!indexHtml.includes("/chat-exportable/"))
      fail("dist index.html does not reference /chat-exportable/ base path");
    if (!distFiles.includes("sw.js")) fail("dist is missing sw.js");
    if (!distFiles.some((name) => name.includes("manifest"))) fail("dist is missing web manifest");
    const assetsDir = path.join(extractDir, "assets");
    console.log(`- dist/assets files: ${(await readdir(assetsDir)).length}`);

    // Open the offline sample in a real browser with networking blocked
    const samplePath = path.join(tempDir, sample);
    const sampleStat = await stat(samplePath);
    console.log(`- Offline sample size: ${(sampleStat.size / 1024).toFixed(1)} KiB`);
    const browser = await chromium.launch();
    const context = await browser.newContext({ javaScriptEnabled: true });
    await context.setOffline(true);
    const page = await context.newPage();
    const externalRequests = [];
    page.on("request", (request) => {
      if (/^https?:\/\//i.test(request.url())) externalRequests.push(request.url());
    });
    await page.route(/^https?:\/\//, (route) => route.abort());
    await page.goto(pathToFileURL(samplePath).href);
    const probe = await page.evaluate(() => ({
      messages: document.querySelectorAll(".ce-message").length,
      katex: document.querySelectorAll(".katex").length,
      mermaidSvg: document.querySelectorAll("figure.ce-mermaid svg").length,
      tables: document.querySelectorAll("table.ce-table").length,
      codeBlocks: document.querySelectorAll("pre.ce-code-pre, pre.shiki").length,
      scripts: document.querySelectorAll("script").length,
      csp: document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute("content"),
      title: document.title,
      text: document.querySelector(".ce-doc")?.textContent?.slice(0, 200) ?? "",
    }));
    console.log(
      `- Offline sample probe: messages=${probe.messages} katex=${probe.katex} mermaidSvg=${probe.mermaidSvg} tables=${probe.tables} codeBlocks=${probe.codeBlocks} scripts=${probe.scripts}`,
    );
    if (probe.messages < 3) fail("offline sample does not contain 3 messages");
    if (probe.katex < 1) fail("offline sample is missing KaTeX output");
    if (probe.mermaidSvg < 1) fail("offline sample is missing Mermaid SVG");
    if (probe.tables < 1) fail("offline sample is missing tables");
    if (probe.scripts !== 0) fail("offline sample contains scripts");
    if (!probe.csp?.includes("default-src 'none'")) fail("offline sample lacks strict CSP");
    if (externalRequests.length)
      fail(`offline sample made external requests: ${externalRequests.join(", ")}`);
    if (interactive) {
      await page.goto(pathToFileURL(path.join(tempDir, interactive)).href);
      const policy = await page
        .locator('meta[http-equiv="Content-Security-Policy"]')
        .getAttribute("content");
      if (
        !policy.includes("script-src 'nonce-") ||
        policy.includes("unsafe-eval") ||
        !policy.includes("connect-src 'none'")
      )
        fail("interactive CSP");
      if ((await page.locator("script").count()) !== 1) fail("unexpected runtime count");
      const input = page.locator(".ce-interaction input");
      await input.press("End", { timeout: 5000 });
      const result = await page.locator(".ce-interaction [aria-live]").textContent();
      if (!result.includes("a = 2.884499") || !result.includes("V = 24") || externalRequests.length)
        fail("offline calculation or network");
      console.log("Interactive offline", result);
    }
    if (closure || preview || tag === "v0.9.1") {
      await page.goto(
        pathToFileURL(path.join(tempDir, "chat-exportable-" + tag.slice(1) + "-fidelity.html"))
          .href,
      );
      if (
        (await page.locator(".ce-share").count()) !== 2 ||
        (await page.locator("script[nonce]").count()) !== 1
      )
        fail("fidelity layout or CSP");
      await page.getByRole("spinbutton").fill("15");
      await page.getByRole("slider").first().press("ArrowRight");
      if (
        (await page.locator(".ce-results strong").allTextContents()).join() !== "120,180" ||
        externalRequests.length
      )
        fail("fidelity recomputation");
    }
    if (closure || preview || ["v0.9.0", "v0.9.1"].includes(tag)) {
      for (const name of ["layout", "quiz"]) {
        await page.goto(
          pathToFileURL(
            path.join(tempDir, "chat-exportable-" + tag.slice(1) + "-" + name + ".html"),
          ).href,
        );
        if (
          (await page.locator(".ce-space-card").count()) !== 7 ||
          (await page.locator(".ce-space-connector").count()) !== 5
        )
          fail("layout structure");
        if ((await page.locator("script").count()) !== Number(name === "quiz"))
          fail("script count");
      }
      const radio = page.getByRole("radio").last();
      await radio.press("Space");
      await page.locator(".ce-component button").first().click();
      if (!(await page.locator(".ce-component [role=status]").innerText()).includes("已在本地记录"))
        fail("submit");
      await page.locator(".ce-component button").last().click();
      if ((await radio.isChecked()) || externalRequests.length) fail("reset or network");
    }
    await context.close();
    await browser.close();

    if (!process.exitCode) {
      console.log(
        `PASS: release ${tag} assets verified (checksums, dist tarball, offline HTML sample).`,
      );
    }
  } finally {
    if (!process.env.CE_EVIDENCE_DIR)
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((error) => {
  fail(error?.stack || String(error));
});
