import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { openExportMenu, pasteAndWait, readFixture, waitForMermaid } from "./helpers";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("untrusted paste input", () => {
  test("malicious HTML paste executes no script and triggers no external requests", async ({
    page,
    baseURL,
  }) => {
    if (!baseURL) throw Error("Missing test server URL");
    const origin = new URL(baseURL).origin;
    const externalRequests: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (/^https?:\/\//i.test(url) && new URL(url).origin !== origin) {
        externalRequests.push(url);
      }
    });
    await page.route(
      (url) => /^https?:$/.test(url.protocol) && url.origin !== origin,
      (route) => route.abort(),
    );
    await page.goto("/");
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      "content",
      /script-src 'self'/,
    );
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");

    await pasteAndWait(page, { html: readFixture("malicious-html.html") });
    await page.waitForTimeout(300);

    const probe = await page.evaluate(() => {
      const article = document.getElementById("doc-article")!;
      const attrViolations: string[] = [];
      for (const el of [article, ...article.querySelectorAll("*")]) {
        for (const attr of [...el.attributes]) {
          if (/^on/i.test(attr.name)) attrViolations.push(attr.name);
          if (attr.name === "href" && !/^(?:https?:|mailto:|#)/i.test(attr.value)) {
            attrViolations.push(`href=${attr.value}`);
          }
          if (
            attr.name === "src" &&
            !/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(attr.value)
          ) {
            attrViolations.push(`src=${attr.value}`);
          }
        }
      }
      return {
        url: window.location.href,
        docLocationType: typeof document.location,
        pwned: (window as unknown as { __pwned?: boolean }).__pwned,
        clobbered: (window as unknown as { __clobbered?: boolean }).__clobbered,
        scripts: article.querySelectorAll("script").length,
        frames: article.querySelectorAll(
          "iframe, object, embed, form, input, button[type='submit']",
        ).length,
        svgs: article.querySelectorAll("svg").length,
        attrViolations,
        links: [...article.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      };
    });

    expect(probe.url).toBe(origin+"/chat-exportable/");
    expect(probe.docLocationType).toBe("object");
    expect(probe.pwned).toBeUndefined();
    expect(probe.clobbered).toBeUndefined();
    expect(probe.scripts).toBe(0);
    expect(probe.frames).toBe(0);
    expect(probe.svgs).toBe(0);
    expect(probe.attrViolations).toEqual([]);
    expect(probe.links).toEqual(["https://example.com/ok"]);
    expect(externalRequests).toEqual([]);
  });

  test("raw HTML and javascript: links in Markdown are neutralised", async ({ page }) => {
    await page.goto("/");
    const payload = [
      "# 安全测试",
      "",
      "正文段落。",
      "",
      '<script>window.__mdPwned = true;</script><img src="x" onerror="window.__mdPwned = true">',
      "",
      '<iframe src="https://evil.example/"></iframe>',
      "",
      "[危险](javascript:alert(1)) 与 [数据](data:text/html,<script>alert(1)</script>) 与 [正常](https://example.com/ok)",
    ].join("\n");
    await pasteAndWait(page, { text: payload });
    const probe = await page.evaluate(() => {
      const article = document.getElementById("doc-article")!;
      return {
        pwned: (window as unknown as { __mdPwned?: boolean }).__mdPwned,
        scripts: article.querySelectorAll("script").length,
        frames: article.querySelectorAll("iframe").length,
        eventAttrs: [...article.querySelectorAll("*")].flatMap((el) =>
          [...el.attributes].filter((attr) => /^on/i.test(attr.name)).map((attr) => attr.name),
        ),
        jsLinks: [...article.querySelectorAll("a")].filter((a) =>
          /^(?:javascript|data|vbscript):/i.test(a.getAttribute("href") ?? ""),
        ).length,
        safeLinks: [...article.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      };
    });
    expect(probe.pwned).toBeUndefined();
    expect(probe.scripts).toBe(0);
    expect(probe.frames).toBe(0);
    expect(probe.eventAttrs).toEqual([]);
    expect(probe.jsLinks).toBe(0);
    expect(probe.safeLinks).toEqual(["https://example.com/ok"]);
    await expect(page.locator("#doc-article")).toContainText("危险");
  });

  test("remote images are not loaded until the user explicitly clicks; no referrer is sent", async ({
    page,
  }) => {
    const imageRequests: Array<{ url: string; referer?: string }> = [];
    // Exercise a real second origin. WebKit service workers can bypass Playwright routing.
    const server = createServer((req, res) => {
      imageRequests.push({
        url: "http://" + req.headers.host + req.url,
        referer: req.headers.referer,
      });
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(PNG_1X1);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing loopback listener");
    const src = "http://127.0.0.1:" + address.port + "/pixel.png";
    try {
      await page.goto("/");
      await pasteAndWait(page, { text: "# 图片测试\n\n![远程像素](" + src + ")" });
      const placeholder = page.locator(".ce-image--external");
      await expect(placeholder).toBeVisible();
      await expect(placeholder.locator("img")).toHaveCount(0);
      await expect(placeholder).toContainText(src);
      await page.waitForTimeout(200);
      expect(imageRequests).toEqual([]);

      await placeholder.locator("[data-ce-image-load]").click();
      await expect(placeholder.locator("img.ce-img")).toHaveCount(1);
      expect(imageRequests).toHaveLength(1);
      expect(imageRequests[0].url).toBe(src);
      expect(imageRequests[0].referer ?? "").not.toContain("127.0.0.1");
      await expect(placeholder.locator("img.ce-img")).toHaveAttribute(
        "referrerpolicy",
        "no-referrer",
      );
    } finally {
      server.close();
    }
  });

  test("oversized paste is rejected without freezing the app", async ({ page }) => {
    await page.goto("/");
    const huge = "a".repeat(2_100_000);
    await page.evaluate((textData) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { getData: (type: string) => (type === "text/plain" ? textData : "") },
      });
      document.dispatchEvent(event);
    }, huge);
    await expect(page.locator("#empty-error")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#reading-view")).toBeHidden();
    await expect(page.locator("#empty-error-title")).not.toHaveText("");
  });
});

test.describe("offline HTML export hardening", () => {
  test("exported file from malicious input has no scripts, handlers or external resources and opens offline", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await pasteAndWait(page, { html: readFixture("malicious-html.html") });
    await openExportMenu(page);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.locator("[data-export='html']").click(),
    ]);
    const filePath = path.join(testInfo.outputDir, "malicious-export.html");
    await download.saveAs(filePath);
    expect(download.suggestedFilename()).toMatch(/\.html$/);

    const context = page.context();
    const offlinePage = await context.newPage();
    const requests: string[] = [];
    offlinePage.on("request", (request) => {
      if (/^https?:\/\//i.test(request.url())) requests.push(request.url());
    });
    await offlinePage.route(/^https?:\/\//, (route) => route.abort());
    await offlinePage.goto(pathToFileURL(filePath).href);
    await expect(offlinePage.locator(".ce-message")).not.toHaveCount(0);
    await expect(offlinePage.locator(".ce-doc")).toContainText("恶意输入测试");
    const probe = await offlinePage.evaluate(() => {
      const root = document.documentElement;
      return {
        scripts: document.querySelectorAll("script").length,
        frames: document.querySelectorAll("iframe, object, embed, form, input").length,
        pwned: (window as unknown as { __pwned?: boolean }).__pwned,
        clobbered: (window as unknown as { __clobbered?: boolean }).__clobbered,
        csp: document
          .querySelector('meta[http-equiv="Content-Security-Policy"]')
          ?.getAttribute("content"),
        handlers: [...root.querySelectorAll("*")].flatMap((el) =>
          [...el.attributes].filter((attr) => /^on/i.test(attr.name)).map((attr) => attr.name),
        ),
      };
    });
    expect(probe.scripts).toBe(0);
    expect(probe.frames).toBe(0);
    expect(probe.pwned).toBeUndefined();
    expect(probe.clobbered).toBeUndefined();
    expect(probe.handlers).toEqual([]);
    expect(probe.csp).toContain("default-src 'none'");
    expect(requests).toEqual([]);
    await offlinePage.close();
  });

  test("offline HTML export can be read with JavaScript disabled and makes no requests", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await pasteAndWait(page, { text: readFixture("markdown-transport.md") });
    await waitForMermaid(page);
    await openExportMenu(page);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.locator("[data-export='html']").click(),
    ]);
    const filePath = path.join(testInfo.outputDir, "markdown-export.html");
    await download.saveAs(filePath);

    const browser = page.context().browser()!;
    const context = await browser.newContext({ javaScriptEnabled: false });
    const offlinePage = await context.newPage();
    const requests: string[] = [];
    offlinePage.on("request", (request) => {
      if (/^https?:\/\//i.test(request.url())) requests.push(request.url());
    });
    await offlinePage.route(/^https?:\/\//, (route) => route.abort());
    await offlinePage.goto(pathToFileURL(filePath).href);
    await expect(offlinePage.locator(".ce-doc")).toBeVisible();
    await expect(offlinePage.locator(".ce-doc")).toContainText("混合 Markdown 样本");
    await expect(offlinePage.locator(".ce-doc table")).toBeVisible();
    await expect(offlinePage.locator(".ce-doc .katex").first()).toBeVisible();
    await expect(offlinePage.locator(".ce-doc figure.ce-mermaid svg")).toBeVisible();
    await expect(offlinePage.locator(".ce-doc img.ce-img")).toHaveCount(1);
    expect(requests).toEqual([]);
    await context.close();
  });
});
