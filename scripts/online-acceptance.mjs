import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = process.env.CE_SITE_URL || "https://styayur.github.io/chat-exportable/";
const EXPECTED_VERSION = process.env.CE_EXPECTED_VERSION || "0.20.3";
const FIXTURES = path.join(ROOT, "tests", "fixtures");

const results = [];
let failed = 0;

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? "" });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failed += 1;
    results.push({ name, ok: false, detail: error?.message ?? String(error) });
    console.error(`FAIL  ${name} — ${error?.message ?? String(error)}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function paste(page, { html = "", text = "" }) {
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
    () => {
      const article = document.getElementById("doc-article");
      const reading = document.getElementById("reading-view");
      if (!article || !reading || reading.hidden) return false;
      if (article.getAttribute("aria-busy") === "true") return false;
      return article.dataset.ceRenderMs !== undefined && article.querySelectorAll(".ce-message").length >= 1;
    },
    { timeout: 45000 },
  );
}

async function main() {
  console.log(`Online acceptance for ${SITE} (expected version ${EXPECTED_VERSION})`);
  let html = "";
  let manifestHref = "";

  await check("production page responds HTTP 200 with app shell", async () => {
    const response = await fetch(SITE, { headers: { "User-Agent": "chat-exportable-acceptance" } });
    assert(response.status === 200, `HTTP ${response.status}`);
    html = await response.text();
    const manifestMatch = /<link[^>]+rel="manifest"[^>]+href="([^"]+)"/i.exec(html) ?? /<link[^>]+href="([^"]+)"[^>]+rel="manifest"/i.exec(html);
    manifestHref = manifestMatch ? manifestMatch[1].replace(/&amp;/g, "&") : "manifest.webmanifest";
    const decoded = html.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    assert(/<title>\s*chat-exportable\s*<\/title>/i.test(html), "title missing");
    assert(/id="empty-view"/.test(html), "app shell missing empty-view");
    assert(/Content-Security-Policy/.test(html), "CSP meta missing");
    assert(/script-src 'self'/.test(decoded), "CSP script-src missing");
    assert(!/unsafe-eval/.test(decoded), "CSP allows unsafe-eval");
    return `HTML ${html.length} chars, manifest=${manifestHref}`;
  });

  await check("base-path assets referenced by index.html load", async () => {
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const local = refs.filter((ref) => !/^(?:https?:|data:|#|mailto:)/i.test(ref));
    assert(local.length > 0, "no local asset references found");
    for (const ref of local) {
      const url = new URL(ref, SITE).href;
      const response = await fetch(url, { headers: { "User-Agent": "chat-exportable-acceptance" } });
      assert(response.status === 200, `${url} -> HTTP ${response.status}`);
      if (url.endsWith(".js") || url.includes("/assets/")) {
        assert(url.startsWith(SITE), `asset not under /chat-exportable/: ${url}`);
      }
    }
    return `${local.length} local references OK`;
  });

  await check("PWA manifest and service worker are served", async () => {
    const manifestUrl = new URL(manifestHref, SITE).href;
    const manifestResponse = await fetch(manifestUrl, { headers: { "User-Agent": "chat-exportable-acceptance" } });
    assert(manifestResponse.status === 200, `manifest HTTP ${manifestResponse.status}`);
    const manifest = await manifestResponse.json();
    assert(manifest.name === "chat-exportable", "manifest name mismatch");
    assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, "manifest icons missing");
    for (const icon of manifest.icons) {
      const iconUrl = new URL(icon.src, manifestUrl).href;
      const res = await fetch(iconUrl, { headers: { "User-Agent": "chat-exportable-acceptance" } });
      assert(res.status === 200, `icon ${icon.src} -> HTTP ${res.status}`);
    }
    const swUrl = new URL("sw.js", SITE).href;
    const swResponse = await fetch(swUrl, { headers: { "User-Agent": "chat-exportable-acceptance" } });
    assert(swResponse.status === 200, `sw.js HTTP ${swResponse.status}`);
    const swText = await swResponse.text();
    assert(/workbox|precache/i.test(swText), "sw.js does not look like a Workbox precache worker");
    return `manifest icons ${manifest.icons.length}, sw.js ${swText.length} chars`;
  });

  const chatgptHtml = await readFile(path.join(FIXTURES, "chatgpt-mixed.html"), "utf8");
  const markdown = await readFile(path.join(FIXTURES, "markdown-transport.md"), "utf8");
  const maliciousHtml = await readFile(path.join(FIXTURES, "malicious-html.html"), "utf8");
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "chat-exportable-online-"));
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const consoleProblems = [];
  const externalRequests = [];
  page.on("pageerror", (error) => consoleProblems.push(`pageerror: ${String(error)}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleProblems.push(`console.error: ${msg.text()}`);
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:\/\//i.test(url) && !url.startsWith(SITE)) externalRequests.push(url);
  });

  try {
    await check("app boots in a real browser and exposes expected version", async () => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await page.locator("#empty-view").waitFor({ state: "visible", timeout: 30000 });
      const info = await page.evaluate(() => ({
        version: window.__chatExportable?.version,
        lang: document.documentElement.lang,
      }));
      assert(!!info.version, "window.__chatExportable missing");
      assert(info.version === EXPECTED_VERSION, `version ${info.version} != ${EXPECTED_VERSION}`);
      return `version ${info.version}, lang ${info.lang}`;
    });

    await check("paste & render: Markdown math/code/table/Mermaid", async () => {
      await paste(page, { text: markdown });
      await page.waitForFunction(
        () => {
          const figure = document.querySelector("figure.ce-mermaid");
          return figure && figure.getAttribute("data-ce-mermaid-state") === "ready";
        },
        { timeout: 45000 },
      );
      const probe = await page.evaluate(() => ({
        messages: document.querySelectorAll("#doc-article .ce-message").length,
        headings: document.querySelectorAll("#doc-article .ce-heading").length,
        katex: document.querySelectorAll("#doc-article .katex").length,
        shiki: document.querySelectorAll("#doc-article pre.shiki").length,
        tables: document.querySelectorAll("#doc-article table.ce-table").length,
        mermaidSvg: document.querySelectorAll("#doc-article figure.ce-mermaid svg").length,
      }));
      assert(probe.messages === 1, `messages=${probe.messages}`);
      assert(probe.headings >= 2, `headings=${probe.headings}`);
      assert(probe.katex >= 2, `katex=${probe.katex}`);
      assert(probe.shiki >= 1, `shiki=${probe.shiki}`);
      assert(probe.tables >= 1, `tables=${probe.tables}`);
      assert(probe.mermaidSvg >= 1, `mermaidSvg=${probe.mermaidSvg}`);
      const pwned = await page.evaluate(() => window.__mdPwned);
      assert(pwned === undefined, "Markdown raw HTML executed");
      return `headings=${probe.headings} katex=${probe.katex} shiki=${probe.shiki} tables=${probe.tables} mermaid=${probe.mermaidSvg}`;
    });

    await check("paste & render: synthetic ChatGPT HTML multi-turn", async () => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await paste(page, { html: chatgptHtml });
      await page.waitForFunction(() => document.querySelectorAll("#doc-article .ce-message").length === 3, { timeout: 30000 });
      await page.waitForFunction(
        () => {
          const figure = document.querySelector("figure.ce-mermaid");
          return figure && figure.getAttribute("data-ce-mermaid-state") === "ready";
        },
        { timeout: 45000 },
      );
      const probe = await page.evaluate(() => ({
        messages: document.querySelectorAll("#doc-article .ce-message").length,
        tables: document.querySelectorAll("#doc-article table.ce-table").length,
        math: document.querySelectorAll("#doc-article .katex").length,
        mermaidSvg: document.querySelectorAll("#doc-article figure.ce-mermaid svg").length,
        blockedImages: document.querySelectorAll("#doc-article .ce-image--blocked").length,
        attachmentMissing: document.querySelectorAll("#doc-article .ce-attachment-missing").length,
      }));
      assert(probe.messages === 3, `messages=${probe.messages}`);
      assert(probe.tables >= 1, "table missing");
      assert(probe.math >= 1, "math missing");
      assert(probe.mermaidSvg >= 1, "mermaid svg missing");
      assert(probe.blockedImages >= 1, "blocked image placeholder missing");
      assert(probe.attachmentMissing >= 1, "unavailable attachment marker missing");
      return JSON.stringify(probe);
    });

    let exportedHtmlPath = "";
    await check("exports: Markdown, JSON and self-contained offline HTML", async () => {
      const exportOnce = async (action) => {
        await page.locator("#btn-export").click();
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 60000 }),
          page.locator(`[data-export='${action}']`).click(),
        ]);
        const target = path.join(tempDir, download.suggestedFilename());
        await download.saveAs(target);
        return target;
      };
      const mdPath = await exportOnce("markdown");
      const md = await readFile(mdPath, "utf8");
      assert(md.includes("## 梯度下降") && md.includes("```python"), "Markdown export content incomplete");
      const jsonPath = await exportOnce("json");
      const json = JSON.parse(await readFile(jsonPath, "utf8"));
      assert(json.format === "chat-exportable/conversation", "JSON export envelope wrong");
      assert(json.conversation.messages.length === 3, "JSON messages count wrong");
      exportedHtmlPath = await exportOnce("html");
      const htmlText = await readFile(exportedHtmlPath, "utf8");
      assert(htmlText.includes("chat-exportable/offline-html"), "offline HTML meta missing");
      assert(htmlText.includes("default-src 'none'"), "offline HTML CSP missing");
      assert(!/<script/i.test(htmlText), "offline HTML contains script tag");
      assert(!/<link/i.test(htmlText), "offline HTML contains link tag");
      return `md=${md.length}B json=${json.conversation.messages.length} msgs html=${(htmlText.length / 1024).toFixed(0)}KiB`;
    });

    await check("offline HTML opens from disk with no requests and full fidelity", async () => {
      assert(exportedHtmlPath, "no exported HTML path");
      const offlineContext = await browser.newContext();
      await offlineContext.setOffline(true);
      const offlinePage = await offlineContext.newPage();
      const requests = [];
      offlinePage.on("request", (request) => {
        if (/^https?:\/\//i.test(request.url())) requests.push(request.url());
      });
      await offlinePage.route(/^https?:\/\//, (route) => route.abort());
      await offlinePage.goto(pathToFileURL(exportedHtmlPath).href);
      const probe = await offlinePage.evaluate(() => ({
        messages: document.querySelectorAll(".ce-message").length,
        katex: document.querySelectorAll(".katex").length,
        mermaid: document.querySelectorAll("figure.ce-mermaid svg").length,
        tables: document.querySelectorAll("table.ce-table").length,
        scripts: document.querySelectorAll("script").length,
        csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content"),
      }));
      await offlineContext.close();
      assert(probe.messages === 3, `messages=${probe.messages}`);
      assert(probe.katex >= 1, "KaTeX missing in offline HTML");
      assert(probe.mermaid >= 1, "Mermaid SVG missing in offline HTML");
      assert(probe.tables >= 1, "tables missing in offline HTML");
      assert(probe.scripts === 0, "scripts found in offline HTML");
      assert((probe.csp ?? "").includes("default-src 'none'"), "CSP missing in offline HTML");
      assert(requests.length === 0, `offline HTML issued requests: ${requests.join(", ")}`);
      return JSON.stringify(probe);
    });

    await check("Fidelity cards and linked numeric parameters",async()=>{
      await page.goto(SITE,{waitUntil:"networkidle"});
      await paste(page,{html:await readFile(path.join(FIXTURES,"fidelity.html"),"utf8")});
      const doc=page.locator("#doc-article");
      assert(await doc.locator(".ce-space-card").count()===2,"cards");
      assert(await doc.locator(".ce-share").count()===2,"segments");
      await doc.getByRole("spinbutton").fill("15");
      await doc.getByRole("slider").first().press("ArrowRight");
      assert((await doc.locator(".ce-results strong").allTextContents()).join()==="120,180","recalculation");
      return "2 cards, 2 tracks, number and sliders";
    });

    await check("security smoke: malicious paste does not execute or leak", async () => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      externalRequests.length = 0;
      await page.route(/^https?:\/\/(?!styayur\.github\.io\/chat-exportable\/)/, (route) => route.abort());
      await paste(page, { html: maliciousHtml });
      await page.waitForTimeout(800);
      const probe = await page.evaluate(() => {
        const article = document.getElementById("doc-article");
        const violations = [];
        for (const el of [article, ...article.querySelectorAll("*")]) {
          for (const attr of [...el.attributes]) {
            if (/^on/i.test(attr.name)) violations.push(attr.name);
            if (attr.name === "href" && !/^(?:https?:|mailto:|#)/i.test(attr.value)) violations.push(`href=${attr.value}`);
          }
        }
        return {
          pwned: window.__pwned,
          clobbered: window.__clobbered,
          scripts: article.querySelectorAll("script").length,
          frames: article.querySelectorAll("iframe, object, embed, form").length,
          violations,
        };
      });
      assert(probe.pwned === undefined, "window.__pwned set");
      assert(probe.clobbered === undefined, "window.__clobbered set");
      assert(probe.scripts === 0, "script in article");
      assert(probe.frames === 0, "frame/form in article");
      assert(probe.violations.length === 0, `attribute violations: ${probe.violations.join(", ")}`);
      assert(externalRequests.length === 0, `external requests: ${externalRequests.join(", ")}`);
      return "no script execution, no external requests";
    });

    await check("PWA service worker registers and app reloads offline", async () => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      const ready = await page.evaluate(async () => {
        if (!("serviceWorker" in navigator)) return { supported: false };
        const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 180000));
        const registration = await Promise.race([navigator.serviceWorker.ready, timeout]);
        return {
          supported: true,
          active: Boolean(registration?.active),
          scope: registration?.scope ?? "",
        };
      });
      assert(ready.supported, "service worker unsupported in browser");
      assert(ready.active, "service worker did not become ready within 180s");
      assert(ready.scope === SITE, `unexpected SW scope ${ready.scope}`);
      await page.waitForFunction(() => /离线就绪|Offline ready/.test(document.getElementById("status-text")?.textContent ?? ""), {
        timeout: 30000,
      }).catch(() => undefined);
      await context.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("#empty-view").waitFor({ state: "visible", timeout: 30000 });
      const booted = await page.evaluate(() => ({
        title: document.title,
        version: window.__chatExportable?.version,
      }));
      await context.setOffline(false);
      assert(booted.version === EXPECTED_VERSION, `offline reload version=${booted.version}`);
      return `scope=${ready.scope}, offline reload OK`;
    });

    if(["0.10.1","0.15.0","0.20.0","0.20.1","0.20.2","0.20.3"].includes(EXPECTED_VERSION)) await check("Fidelity reading, sources and Word export",async()=>{
      const html='<div data-d-component="box" data-d-direction="col" data-d-has-border><div data-d-component="row"><div data-d-component="box" data-d-direction="col"><h3>River</h3><p>Trout</p></div><div data-d-component="box" data-d-direction="col"><h3>Forest</h3><p>Birch</p></div></div></div><cite>Field News+2</cite><cite><a href="https://example.org/a">Journal</a></cite>';
      await page.evaluate(html=>{
        const e=new Event("paste",{bubbles:true,cancelable:true});
        Object.defineProperty(e,"clipboardData",{value:{getData:k=>k==="text/html"?html:""}});
        document.dispatchEvent(e);
      },html);
      const root=page.locator("#doc-article");
      await root.locator(".ce-space-row .ce-space-column").first().waitFor({timeout:15000});
      assert(await root.locator(".ce-space-row .ce-space-column").count()===2,"column ownership");
      assert(await root.locator(".ce-reference a").count()===1,"reference link count");
      assert(!/Link unavailable|未提供直接链接|另 \d+ 个来源/.test(await root.innerText()),"reading contamination");
      await page.click("#btn-info");
      await page.click("#info-tab-diagnostics");
      await page.click("#citation-review summary");
      const entries=page.locator("#citation-review li");
      await entries.nth(1).waitFor({state:"visible",timeout:15000});
      assert(await entries.count()===2 && (await entries.first().innerText()).includes("0/3"),"missing source count");
      assert((await entries.nth(1).innerText()).includes("1/1") && await entries.nth(1).locator("a").getAttribute("href")==="https://example.org/a","source destination");
      await page.keyboard.press("Escape");
      await page.click("#btn-export");
      const [download]=await Promise.all([page.waitForEvent("download"),page.click('[data-export="docx"]')]);
      const content=await readFile(await download.path());
      assert(content.readUInt32LE(0)===0x04034b50 && content.includes("Trout") && content.includes("Birch"),"DOCX payload");
      return "2 groups, 1 real link, 3 missing, valid Word package signature";
    });

    if (["0.15.0","0.20.0","0.20.1","0.20.2","0.20.3"].includes(EXPECTED_VERSION)) await check("Workstation offline CEA and local library", async () => {
      await context.setOffline(true);
      try {
        await page.click("#btn-export");
        const [file] = await Promise.all([
          page.waitForEvent("download"), page.click('[data-export="cea"]'),
        ]);
        const buffer = await readFile(await file.path());
        assert(buffer.includes("document/conversation.json") && !buffer.includes("original/clipboard."), "CEA source policy");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.click("#btn-info");
        await page.locator("#local-file").setInputFiles({ name: "sample.cea", mimeType: "application/zip", buffer });
        await page.locator("#doc-article").getByText("Birch", { exact: true }).first().waitFor();
        await page.click("#btn-more");
        await page.click("[data-more=save]");
        await page.locator("#toast.is-visible").waitFor();
        await page.click("#btn-more");
        await page.click("[data-more=sessions]");
        await page.locator("#library-tools input[type=search]").fill("Trout");
        await page.locator(".session-item:visible").first().waitFor();
        assert(await page.locator(".session-item:visible").count() === 1, "library count");
        return "offline CEA round trip, original excluded, one IndexedDB entry";
      } finally {
        await context.setOffline(false);
      }
    });

    if(["0.20.0","0.20.1","0.20.2","0.20.3"].includes(EXPECTED_VERSION))await check("Interoperability legend, compact media and stable field edit",async()=>{
      await page.reload({waitUntil:"domcontentloaded"});
      await page.waitForFunction(()=>window.__chatExportable);
      await paste(page,{html:await readFile(path.join(FIXTURES,"relations.html"),"utf8")});
      await page.waitForSelector(".ce-legend .ce-swatch");
      assert(await page.locator(".ce-chart-frame svg g rect").count()===6,"chart marks");
      assert(await page.locator(".ce-media-entry").count()===2,"media rows");
      await page.click("#btn-more");await page.click("[data-more=organize]");
      const option=page.locator("#work-node option").filter({hasText:"v0.10.1"});
      await page.selectOption("#work-node",{label:await option.innerText()});
      await page.fill("#work-text","First series");await page.click("#work-apply");
      await page.locator(".ce-legend").filter({hasText:"First series"}).waitFor();
      return "six marks, two compact entries, edited legend";
    });
    await check("no unexpected browser console errors or external requests", async () => {
      assert(consoleProblems.length === 0, consoleProblems.join(" | "));
      assert(externalRequests.length === 0, externalRequests.join(", "));
      return "clean";
    });
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }

  console.log("");
  console.log(`Summary: ${results.filter((r) => r.ok).length}/${results.length} checks passed`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
