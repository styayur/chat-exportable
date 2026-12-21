import { it, expect } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { conversationToPlainText } from "../../src/core/ir";
import { conversationToJson } from "../../src/core/serialize/toJson";
import { renderMathToHtml } from "../../src/render/math";

const parse = (text = "", html = "") => buildConversation({ text, html }).conversation;
const first = (text = "", html = "") => parse(text, html).messages[0].blocks[0];

it("separates leaked diagram CSS from labels and preserves fenced CSS", () => {
  const css = String.raw`\#chatgpt-mermaid-\_x{font-family:Arial;}\#chatgpt-mermaid-\_x .node{fill:red;}`;
  const doc = parse("# Map\n\n" + css + "NorthSouth\n\n" + "~~~css\n" + css + "\n~~~");
  expect(conversationToPlainText(doc).match(/font-family/g)).toHaveLength(1);
  expect(conversationToPlainText(doc)).toContain("NorthSouth");
  expect(doc.diagnostics.map((d) => d.code)).toContain("diagram-partial");
});
it("keeps axis labels distinct from observations", () => {
  expect(first("0 ms20 ms40 ms60 msSeries")).toMatchObject({ kind: "chart", level: "partial" });
});
it("normalizes transported aligned math", () => {
  const b = first(String.raw`\\[ \begin{aligned} x&=1\\\ y&=2 \end{aligned} \\]`);
  expect(b.type).toBe("math");
  if (b.type === "math") expect(renderMathToHtml(b.tex, true).ok).toBe(true);
});
it("binds DOI and source without loading icons", () => {
  const doc = parse(
    "[Study](https://doi.org/10.5555/a)\n\n[image](https://www.google.com/s2/favicons?domain=j.example)\n\nJournal",
  );
  expect(doc.messages[0].blocks[0]).toMatchObject({ kind: "reference" });
  expect(conversationToPlainText(doc)).toBe("Study\n\nJournal");
});
it("keeps comparison dimensions together", () => {
  expect(first("Speed\n\n12 → **15**\n\nQuality\n\n3 → **4**")).toMatchObject({
    kind: "comparison",
  });
});
it("recovers image links", () => {
  expect(parse("[Map](https://example.org/a.jpg)").stats.imageCount).toBe(1);
});
it("uses only explicit slider state", () => {
  const doc = parse("", '<p>Controls</p><input type="range" aria-label="Width" value="23">');
  expect(conversationToPlainText(doc)).toContain("23");
  expect(doc.diagnostics.map((d) => d.code)).toContain("snapshot-partial");
});
it("excludes scores from navigation without losing text", () => {
  const doc = parse("# **7.6 / 10**\n\n## Chapter");
  expect(doc.stats.headingCount).toBe(1);
  expect(doc.title).toBe("Chapter");
  expect(conversationToPlainText(doc)).toContain("7.6 / 10");
});
it("uses explicit series and preserves rich JSON", () => {
  const doc = parse(
    "",
    '<table data-chart="stacked"><tr><th>Team</th><th>A</th><th>B</th></tr><tr><td>X</td><td>7</td><td>2</td></tr></table>',
  );
  expect(doc.messages[0].blocks[0]).toMatchObject({ kind: "stacked", level: "reconstructed" });
  expect(parse(conversationToJson(doc)).messages).toEqual(doc.messages);
});
