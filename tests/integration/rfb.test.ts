import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import * as sdk from "../../src/sdk";
import { blocksToPlainText } from "../../src/core/ir";

type Case = { id: string; html?: string; text?: string; tokens: string[] };
const cases: Case[] = JSON.parse(readFileSync("tests/rfb/v1.json", "utf8")).cases;
const parse = (c: Case) => sdk.parse({ html: c.html ?? "", text: c.text ?? "" });
const read = (id: string) => parse(cases.find((c) => c.id === id)!);
for (const c of cases)
  it("RFB v1 content, order, clean exports and round trip · " + c.id, async () => {
    const doc = parse(c);
    const html = (await sdk.exportHTML(doc)).html;
    const body = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(".ce-export-content")!;
    const md = sdk.exportMarkdown(doc);
    const json = sdk.exportJSON(doc);
    expect(sdk.validate(json).messages).toEqual(doc.messages);
    for (const output of [
      blocksToPlainText(doc.messages.flatMap((m) => m.blocks)),
      md,
      body.textContent!,
    ]) {
      let offset = 0;
      for (const token of c.tokens) {
        const i = output.indexOf(token, offset);
        expect(i, token).toBeGreaterThanOrEqual(offset);
        expect(output.split(token).length - 1, token).toBe(1);
        offset = i + token.length;
      }
      expect(output).not.toMatch(/INTERNAL|线性表示|Linear view|只有刻度/);
      if (c.id !== "research")
        expect(output).not.toMatch(
          /Link unavailable|未提供直接|Additional sources unavailable|个来源不可恢复/,
        );
    }
    expect(body.querySelector(".ce-loss,script,iframe,[onclick],img[src^=http]")).toBeNull();
    if (c.id === "research")
      expect([...body.querySelectorAll("a")].map((a) => a.href)).toEqual([
        "https://example.org/doc",
      ]);
  });
it("RFB v1 preserves explicit siblings, captions, status and directional evidence", () => {
  const doc = read("field");
  expect(doc.messages[0].blocks).toMatchObject([
    { type: "paragraph" },
    {
      layout: { kind: "card" },
      level: "exact",
      blocks: [
        {
          layout: { kind: "row" },
          blocks: [
            {
              layout: { kind: "column" },
              blocks: [{ type: "heading" }, { source: "caption" }, { type: "paragraph" }],
            },
            {
              layout: { kind: "column" },
              blocks: [{ type: "heading" }, { source: "badge" }, { type: "list" }],
            },
          ],
        },
        {
          layout: { kind: "flow" },
          blocks: [{ type: "paragraph" }, { layout: { arrow: "→" } }, { type: "paragraph" }],
        },
      ],
    },
    { type: "paragraph" },
  ]);
  expect(sdk.exportMarkdown(doc)).toMatch(/^(?:> )?- .*North/m);
  expect(sdk.exportMarkdown(doc)).toContain("Inspect → Pick");
});
it("RFB v1 does not lose an unrecognized child's ownership", () => {
  const doc = read("museum");
  expect(doc.messages[0].blocks[0]).toMatchObject({
    layout: { kind: "card" },
    blocks: [
      {
        layout: { kind: "grid", columns: 2 },
        blocks: [
          { layout: { kind: "container" } },
          { blocks: [{ layout: { kind: "group" }, level: "partial" }] },
        ],
      },
      { type: "table" },
      { type: "list" },
    ],
  });
  expect(doc.diagnostics.map((d) => d.code)).toContain("component-unknown");
});
it("RFB v1 describes grouped citations separately from ordinary links", () => {
  const doc = read("research");
  expect(sdk.analyze(doc)).toMatchObject({
    citations: [
      { name: "Atlas Press+2", total: 3, missingCount: 3, urls: [] },
      { name: "Survey", total: 1, missingCount: 0, urls: ["https://example.org/doc"] },
      { name: "Field notes", missingCount: 1 },
      { name: "Catalog", missingCount: 1 },
    ],
  });
  expect(doc.diagnostics.map((d) => d.code)).toEqual(
    expect.arrayContaining(["link-blocked", "reference-partial"]),
  );
  expect(sdk.analyze(read("plain"))).toMatchObject({
    citations: [
      { total: 3, missingCount: 3, urls: [] },
      { total: 1, missingCount: 1, urls: [] },
    ],
  });
});

import { createHash } from "node:crypto";
it("freezes the synthetic RFB v1 evaluation panel", () => {
  const meta = JSON.parse(
    readFileSync("tests/fixtures/manifest.json", "utf8"),
  ).evaluationPanels.find((e: { path: string }) => e.path === "tests/rfb/v1.json");
  expect(meta.provenance).toBe("synthetic");
  expect(meta.capturedAt).toBeNull();
  expect(createHash("sha256").update(readFileSync(meta.path)).digest("hex")).toBe(meta.sha256);
});
function wordParts(doc: ReturnType<typeof sdk.parse>) {
  const bytes = sdk.exportDOCX(doc);
  const view = new DataView(bytes.buffer);
  let i = 0;
  const parts = new Map<string, Document>();
  const decode = (at: number, len: number) =>
    new TextDecoder().decode(bytes.subarray(at, at + len));
  while (view.getUint32(i, true) === 0x04034b50) {
    const nameLength = view.getUint16(i + 26, true),
      length = view.getUint32(i + 18, true);
    const key = decode(i + 30, nameLength);
    i += 30 + nameLength;
    const xml = new DOMParser().parseFromString(decode(i, length), "application/xml");
    expect(xml.querySelector("parsererror")).toBeNull();
    parts.set(key, xml);
    i += length;
  }
  expect(view.getUint32(i, true)).toBe(0x02014b50);
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  expect(parts.size).toBe(6);
  return parts;
}
for (const c of cases)
  it("RFB v1 DOCX native order and relationships · " + c.id, () => {
    const parts = wordParts(parse(c));
    const body = parts.get("word/document.xml")!;
    const text = body.documentElement.textContent!;
    let offset = 0;
    for (const token of c.tokens) {
      const i = text.indexOf(token, offset);
      expect(i, token).toBeGreaterThanOrEqual(offset);
      expect(text.split(token)).toHaveLength(2);
      offset = i + token.length;
    }
    if (c.id === "museum") {
      for (const tag of ["w:pStyle", "w:tbl", "w:numPr", "w:ind"])
        expect(body.getElementsByTagName(tag).length).toBeGreaterThan(0);
    }
    const rels = parts.get("word/_rels/document.xml.rels")!;
    const links = Array.from(rels.querySelectorAll("[TargetMode=External]"), (n) =>
      n.getAttribute("Target"),
    );
    expect(links).toEqual(
      c.id === "research"
        ? ["https://example.org/doc"]
        : c.id === "plain"
          ? ["https://example.org/a"]
          : [],
    );
    expect(text).not.toMatch(/INTERNAL|Incomplete source|只有刻度/);
  });
it("retains author prose and filters only stamped archive notes on HTML re-import", async () => {
  const doc = sdk.parse({
    html: '<div data-message-author-role="assistant"><p>Link unavailable</p><cite>Ridge Press+2</cite></div>',
    text: "",
  });
  const archive = (await sdk.exportHTML(doc)).html;
  const legacy = archive.replace(
    "Ridge Press+2</p>",
    'Ridge Press+2</p><small class="ce-loss">LEGACY_REPORT</small>',
  );
  expect(legacy).toContain("LEGACY_REPORT");
  const restored = sdk.parse({ html: legacy, text: "" });
  expect(restored.messages.map((m) => m.role)).toEqual(["assistant"]);
  expect(sdk.exportMarkdown(restored)).toContain("Link unavailable");
  expect(sdk.exportMarkdown(restored)).not.toMatch(/LEGACY_REPORT|Exported|chat-exportable/);
  expect(sdk.readingEvidence(restored).missingCount).toBe(3);
});
it("isolates metadata in legacy envelopes and treats URLs as data", async () => {
  const old = sdk.serialize(read("research"));
  const b = old.conversation.messages[0].blocks.find((b) => b.type === "semantic")!;
  if (b.type !== "semantic") throw Error("Expected a source");
  b.missing = "OLD_WARNING";
  const doc = sdk.validate(JSON.stringify(old));
  expect(sdk.readingEvidence(doc).structures.some((x) => x.reason === "OLD_WARNING")).toBe(true);
  expect(sdk.exportMarkdown(doc)).not.toContain("OLD_WARNING");
  expect((await sdk.exportHTML(doc)).html).not.toContain("OLD_WARNING");
  const html =
    '<a data-citation href="https://example.org/q?a=b&amp;c=2">Museum+2</a><cite></cite><div class="ce-loss">Original</div>';
  const a = sdk.parse({ html, text: "" });
  expect(sdk.readingEvidence(a).citations).toMatchObject([
    { total: 3, missingCount: 2, urls: ["https://example.org/q?a=b&c=2"] },
    { status: "unresolved" },
  ]);
  expect(sdk.exportMarkdown(a)).toContain("Original");
});
it("infers repeated image groups only with a repeated heading and field pattern", () => {
  const sample = (id: string) =>
    [
      "### " + id,
      "[Cover](https://example.org/" + id + ".png)",
      "## Catalogue " + id,
      "Folio",
      "Linen",
      "An extended description of this work follows.",
    ].join("\n\n");
  const doc = sdk.parse(sample("A") + "\n\n" + sample("B"));
  expect(
    sdk.readingEvidence(doc).structures.filter((n) => n.rule === "repeated-figure@1"),
  ).toHaveLength(2);
  expect(
    sdk
      .readingEvidence(sdk.parse(sample("A")))
      .structures.some((n) => n.rule === "repeated-figure@1"),
  ).toBe(false);
  expect(sdk.connections(doc)).toHaveLength(0);
  expect(sdk.exportMarkdown(doc)).toContain("https://example.org/B.png");
});

it("keeps mid-sentence sources inline across HTML and historical envelope validation", async () => {
  const html =
    '<p>Start <cite><a href="https://example.org/real">Folio+2</a></cite> and <span data-citation>Appendix</span> end</p>';
  const doc = sdk.parse({ html, text: "" });
  const copy = sdk.validate(sdk.exportJSON(doc));
  expect(copy.messages[0].blocks).toHaveLength(1);
  expect(sdk.readingEvidence(copy).citations).toMatchObject([
    { name: "Folio+2", missingCount: 2 },
    { name: "Appendix", missingCount: 1 },
  ]);
  const offline = await sdk.exportHTML(copy);
  const root = new DOMParser().parseFromString(offline.html, "text/html");
  expect(root.querySelectorAll(".ce-p cite")).toHaveLength(2);
  expect(root.querySelector(".ce-p")?.textContent).toBe("Start Folio+2 and Appendix end");
});
it("never promotes hidden table, code, control or nested label payloads into reading text", () => {
  const html =
    '<pre>Visible<span hidden>INTERNAL</span></pre><div style="display:none"><input type="range" value="3"></div><table><tr hidden><td>INTERNAL</td></tr><tr><td>A</td><td aria-hidden="true">INTERNAL</td></tr></table><dl><dt hidden>INTERNAL</dt><dd>B</dd></dl>';
  const doc = sdk.parse({ html, text: "" });
  expect(sdk.exportMarkdown(doc)).toContain("Visible");
  expect(sdk.exportJSON(doc)).not.toContain("INTERNAL");
  expect(sdk.readingEvidence(doc).structures).toHaveLength(0);
});

it("prints the leading title once and preserves a deliberately different document title", async () => {
  const doc = sdk.parse("# Short title\n\nArticle");
  const title = async () =>
    new DOMParser()
      .parseFromString((await sdk.exportHTML(doc)).html, "text/html")
      .querySelector(".ce-export-title")?.textContent;
  expect(await title()).toBeUndefined();
  doc.title = "Edited title";
  expect(await title()).toBe("Edited title");
});

it("skips hidden message ancestors and hidden content roots without losing visible siblings", () => {
  for (const html of [
    '<div class="sf-hidden"><div data-message-author-role="assistant"><p>INTERNAL</p></div></div><div data-message-author-role="user"><p>Visible</p></div>',
    '<div data-message-author-role="assistant"><div class="markdown" hidden>INTERNAL</div><h3>Visible</h3></div>',
    '<div aria-hidden="true"><div class="markdown">INTERNAL</div></div><div class="markdown">Visible</div>',
    '<div data-message-author-role="assistant"><div class="markdown">Visible</div><h3>Last heading</h3></div>',
  ]) {
    const md = sdk.exportMarkdown(sdk.parse({ html, text: "" }));
    expect(md).toContain("Visible");
    expect(md).not.toContain("INTERNAL");
    if (html.includes("Last heading")) expect(md).toContain("Last heading");
  }
});

it("accepts a repeated pair of short fields at the very end of a document", () => {
  const entries = ["a", "b"].map((id) =>
    ["### " + id, "[Image](https://example.org/" + id + ".png)", "## Study", "Ink", "Blue"].join(
      "\n\n",
    ),
  );
  const doc = sdk.parse(entries.join("\n\n"));
  expect(
    sdk.readingEvidence(doc).structures.filter((s) => s.rule === "repeated-figure@1"),
  ).toHaveLength(2);
  expect(sdk.connections(doc)).toHaveLength(0);
});
