import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "@playwright/test";
import * as sdk from "../sdk-dist/node.mjs";
const read = (f) => readFileSync(f, "utf8").replace(/^\uFEFF/, "");
const args = process.argv.slice(2);
const privateMode = args[0] === "--private";
if (args.length && (!privateMode || args.length !== 2))
  throw Error("Use --private PATH to run only local consented evidence");
const cases = privateMode
  ? JSON.parse(read(args[1]))
  : [
      {
        provenance: "synthetic",
        capturedAt: null,
        html: read("tests/fixtures/fidelity.html"),
        expected: {
          cards: 2,
          grids: 1,
          bars: [
            [
              [75, "green"],
              [25, "red"],
            ],
            [[30, "neutral"]],
          ],
          tones: ["green", "red"],
          controls: [
            ["number", 12, 1, 500, 1, null],
            ["range", 6, 2, 20, 2, "份"],
            ["range", 1.5, 0.5, 5, 0.5, "kg"],
          ],
          initial: ["72", "108"],
          hypothesis: false,
          change: [0, "15"],
          after: ["90", "135"],
        },
      },
      JSON.parse(read("tests/cfb/held-out-v6.json")),
    ];
if (!Array.isArray(cases) || !cases.length) throw Error("No cases");
const rows = [];
const browser = await chromium.launch();
try {
  for (const [index, sample] of cases.entries()) {
    if (
      privateMode
        ? !["saved-dom", "clipboard-html"].includes(sample.provenance) ||
          !sample.consent ||
          !Date.parse(sample.capturedAt) ||
          !sample.path
        : sample.provenance !== "synthetic" || sample.capturedAt !== null
    )
      throw Error("Missing provenance, scope or consent");
    const expected = sample.expected;
    const input = { html: privateMode ? read(sample.path) : sample.html, text: "" };
    const observed = sdk.parse(input);
    if (expected.hypothesis) {
      const controlsOnly = sdk.nodeEntries(observed).flatMap(e => e.node.interaction ?? []);
      if (!controlsOnly.length || controlsOnly.some(m => m.hypothesis || m.outputs.length))
        throw Error("Undeclared function on default import");
    }
    const doc = expected.hypothesis ? sdk.parse(input, {productTrial:true}) : observed;
    const nodes = sdk
      .nodeEntries(doc)
      .filter((e) => e.kind.startsWith("semantic:"))
      .map((e) => e.node);
    const models = nodes.flatMap((n) => (n.interaction ? [n.interaction] : []));
    const controls = models.flatMap((m) =>
      m.controls.map((c) => [c.kind, c.initial, c.min, c.max, c.step, c.unit ?? null]),
    );
    const check = (id, want, got) =>
      rows.push({
        case: index,
        id,
        ok: isDeepStrictEqual(want, got),
        ...(privateMode ? {} : { expected: want, actual: got }),
      });
    const count = (k) => nodes.filter((n) => n.layout?.kind === k).length;
    check("cards", expected.cards, count("card"));
    check("grids", expected.grids, count("grid"));
    check(
      "bars",
      expected.bars,
      nodes
        .filter((n) => n.layout?.segments)
        .map((n) => n.layout.segments.map((s) => [s.percent, s.tone])),
    );
    check(
      "metric colors",
      expected.tones,
      nodes.flatMap((n) => (n.layout?.tone ? [n.layout.tone] : [])),
    );
    check("controls", expected.controls, controls);
    check(
      "detection denominator",
      [expected.cards, expected.grids, expected.bars.length, expected.controls.length],
      [
        count("card"),
        count("grid"),
        nodes.filter((n) => n.layout?.segments).length,
        controls.length,
      ],
    );
    check(
      "inference separated",
      !!expected.hypothesis,
      models.some((m) => m.hypothesis && sdk.grade(m) === "I1"),
    );
    const reopened = sdk.validate(sdk.exportJSON(doc));
    check("JSON", true, isDeepStrictEqual(doc.messages, reopened.messages));
    const page = await browser.newPage({ offline: true, serviceWorkers: "block" });
    const requests = [];
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(1);
    });
    for (const interactive of models.length ? [false, true] : [false]) {
      const { html } = await sdk.exportHTML(reopened, { interactive, locale: "en" });
      await page.goto("about:blank");
      await page.setContent(html);
      check(
        interactive ? "nonce reader" : "archive scripts",
        Number(interactive),
        await page.locator("script").count(),
      );
      check(
        interactive ? "interactive controls" : "archive inputs",
        interactive ? controls.length : 0,
        await page.locator(".ce-interaction input").count(),
      );
      check(
        "initial output",
        expected.initial,
        await page.locator(".ce-results strong").allTextContents(),
      );
    }
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      check(
        "width " + width,
        true,
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      );
    }
    if (expected.change) {
      const [i, value] = expected.change;
      await page.locator(".ce-interaction input").nth(i).fill(value, { timeout: 4000 });
      check(
        expected.hypothesis ? "hypothetical calculation only" : "declared calculation",
        expected.after,
        await page.locator(".ce-results strong").allTextContents(),
      );
      await page.locator(".ce-interaction button").first().click();
      check("reset", expected.initial, await page.locator(".ce-results strong").allTextContents());
    }
    check("network attempts", 0, requests.length);
    await page.close();
  }
  const ok = rows.every((r) => r.ok);
  console.log(
    JSON.stringify(
      {
        version: 6,
        suite: privateMode ? "private" : "synthetic",
        cases: cases.length,
        checks: rows.length,
        passed: rows.filter((r) => r.ok).length,
        originalBehavior: privateMode ? "PARTIAL" : "NOT_APPLICABLE",
        rows,
      },
      null,
      2,
    ),
  );
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
}
