import { readFileSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { chromium } from "@playwright/test";
import * as sdk from "../sdk-dist/node.mjs";
const read = (f) => readFileSync(f, "utf8");
const sample = read("tests/fixtures/consonance.html");
const hold = JSON.parse(read("tests/cfb/held-out-v5.json"));
const parse = (html) => sdk.parse({ html, text: "" });
const doc = parse(sample);
const dims = ["text", "hierarchy", "spatial", "structural", "visual", "state", "behavioral"];
const rows = [];
function check(area, id, expected, actual) {
  rows.push({ area, id, expected, actual, ok: equal(expected, actual) });
}
const byId = (d, id) => sdk.nodeEntries(d).find((e) => e.id === id)?.node;
const edges = (d) => sdk.connections(d).map((c) => [c.from, c.arrow, c.to]);
const plain = (d, id) => byId(d, id)?.blocks?.[0]?.children[0]?.value;
check(
  "text",
  "card labels",
  [
    "多模态空间观测",
    "Spatial Cognition",
    "联合约束优化",
    "空间查询内核",
    "V2Wpro World Runtime",
    "Jielliuq",
    "Skimmer-Scraper",
  ],
  sdk
    .nodeEntries(doc)
    .filter((e) => e.node.layout?.kind === "card")
    .map((e) => {
      const first = e.node.blocks[0].children[0];
      return first.value ?? first.children[0].value;
    }),
);
check(
  "hierarchy",
  "branch owners",
  ["grid", "card", "card"],
  [byId(doc, "n19"), ...byId(doc, "n19").blocks].map((n) => n.layout.kind),
);
check(
  "structural",
  "explicit endpoints",
  [
    ["n5", "↓", "n12"],
    ["n12", "↓", "n19"],
    ["n19", "↓", "n33"],
    ["n33", "↓", "n38"],
    ["n38", "↓", "n42"],
  ],
  edges(doc),
);
check(
  "structural",
  "unknown",
  [],
  edges(parse('<div class="card">one</div><div class="card">two</div>')),
);
check(
  "structural",
  "ambiguous group",
  true,
  parse("<fieldset><label><input type=radio>A</label></fieldset>").diagnostics.some(
    (d) => d.code === "component-incomplete",
  ),
);
const held = parse(hold.html);
const [link] = sdk.connections(held);
const q = sdk.nodeEntries(held).find((e) => e.kind === "interaction").node.interaction.controls[0];
check("structural", "separate synthetic holdout", hold.expected, [
  plain(held, link.from),
  link.arrow,
  plain(held, link.to),
  q.prompt,
  ...q.labels,
  q.value,
]);
check(
  "state",
  "initial",
  [-1, 1],
  byId(doc, "n45").interaction.controls.map((c) => c.value),
);
check(
  "structural",
  "round trip",
  sdk.identity(doc).nodes.map((n) => n.id),
  sdk.identity(sdk.validate(sdk.exportJSON(doc))).nodes.map((n) => n.id),
);
for (const [version, input] of [
  [1, "# Plain"],
  [2, "# Rates\n\nA: 8%\n\nB: 92%"],
  [3, read("tests/fixtures/reanimation.md")],
]) {
  const d = sdk.parse(input);
  check(
    "structural",
    "legacy " + version,
    [version, true],
    [sdk.serialize(d).schemaVersion, equal(sdk.validate(sdk.exportJSON(d)).messages, d.messages)],
  );
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true });
  const requests = [];
  page.on("request", (r) => {
    if (/^http/.test(r.url())) requests.push(r.url());
  });
  const hostile = parse(
    sample.replace("两项", "&lt;/script&gt;&lt;img src=https://example.org/x onerror=bad()&gt;") +
      "<script>bad()</script><svg onload=bad()><foreignObject>x</foreignObject></svg>",
  );
  const live = await sdk.exportHTML(hostile, { interactive: true });
  await page.setContent(live.html);
  check(
    "structural",
    "audited reader",
    [1, 0],
    [
      await page.locator("script").count(),
      await page.locator("form,iframe,object,[onload],[onerror],img[src^=http]").count(),
    ],
  );
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await page.evaluate(() => {
      const [a, b] = Array.from(document.querySelectorAll(".ce-space-grid > .ce-space-card"), (c) =>
        c.getBoundingClientRect(),
      );
      return {
        paired: a.y === b.y,
        overlap: b.left < a.right && b.top < a.bottom,
        wrap: document.documentElement.scrollWidth <= innerWidth + 1,
        accent: getComputedStyle(document.querySelector(".ce-emphasis")).borderInlineStartWidth,
      };
    });
    check("visual", "overflow and emphasis " + width, [true, "3px"], [result.wrap, result.accent]);
    check("spatial", "non-intersection " + width, false, result.overlap);
    if (width >= 768) check("spatial", "parallel " + width, true, result.paired);
  }
  const status = page.locator(".ce-component [role=status]");
  const submit = page.locator(".ce-component button").first();
  await submit.click();
  check("behavioral", "required", true, (await status.textContent()).includes("*"));
  const radio = page.getByRole("radio").last();
  await radio.press("Space");
  await page.getByRole("checkbox").last().check();
  await submit.click();
  check(
    "behavioral",
    "local submit",
    true,
    (await status.textContent()).includes("Recorded locally"),
  );
  check(
    "state",
    "independent choices",
    [false, true, true, true],
    await page.locator("input").evaluateAll((list) => list.map((n) => n.checked)),
  );
  await page.locator(".ce-component button").last().click();
  check(
    "behavioral",
    "reset",
    [false, false, true, false],
    await page.locator("input").evaluateAll((list) => list.map((n) => n.checked)),
  );
  check("behavioral", "no network", [], requests);
  console.log(
    JSON.stringify(
      {
        version: 5,
        provenance: "synthetic",
        createdAt: "2026-12-26",
        capturedAt: null,
        source:
          "Public MIT fixtures, hand-authored HTML, generated hostile variant, historical models. No personal data.",
        browser: browser.version(),
        realClipboard: null,
        realDOM: null,
        dimensions: Object.fromEntries(
          dims.map((d) => [d, rows.filter((r) => r.area === d).every((r) => r.ok)]),
        ),
        rows,
      },
      null,
      2,
    ),
  );
  if (rows.some((r) => !r.ok)) process.exitCode = 1;
} finally {
  await browser.close();
}
