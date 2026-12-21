import { it, expect } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { conversationToJson, parseConversationJson } from "../../src/core/serialize/toJson";
import { conversationToMarkdown } from "../../src/core/serialize/toMarkdown";
import { renderConversationInto } from "../../src/render/renderConversation";
import { buildOfflineHtml } from "../../src/export/exportHtml";
import { conversationToPlainText } from "../../src/core/ir";
import { InputLimitError } from "../../src/core/limits";
const html = (html: string) => buildConversation({ html, text: "" }).conversation;
const text = (text: string) => buildConversation({ html: "", text }).conversation;
const forbidden = [
  "<script>1</script>",
  "<foreignObject/>",
  '<image href="https://example.org/p"/>',
  '<a href="javascript:void(0)"/>',
  '<use href="#x"/>',
  "<animate/>",
  "<set/>",
  "<filter/>",
  "<feImage/>",
  '<style>@import "https://example.org";</style>',
  '<g onclick="x"/>',
  '<line stroke="url(#x)"/>',
  '<path fill="url(https://example.org)"/>',
  '<text id="body">ID</text>',
  '<g style="display:none"/>',
  '<circle onload="x"/>',
  '<rect width="1e1000"/>',
  '<path d="' + "M1 2".repeat(4500) + '"/>',
  "<g>".repeat(17) + "</g>".repeat(17),
  "<g/>".repeat(513),
];
it.each(forbidden.map((payload, i) => [i, payload] as const))(
  "rejects unsafe or unbounded diagram %i",
  async (_, payload) => {
    const doc = html("<svg><title>Label</title>" + payload + "</svg>");
    expect(doc.diagnostics.map((d) => d.code)).toContain("svg-ignored");
    const root = document.createElement("article");
    await renderConversationInto(root, doc, { mode: "export", locale: "en", highlight: false });
    expect(root.querySelector("svg")).toBeNull();
    expect(root.textContent).toContain("Label");
  },
);
it.each([
  "javascript:1",
  "file:///local",
  "vbscript:1",
  "data:text/html,abc",
  "//example.org",
  "data:image/svg+xml;base64,AAAA",
  "blob:https://example.org/1",
  "ftp://example.org",
  "about:blank",
  "chrome:settings",
  "javascript&colon;1",
  "filesystem:https://test",
  "tel:012",
  "ws://example.org",
])("rejects non-web image %s", (src) => {
  expect(html('<p><img src="' + src + '"></p>').messages[0].blocks[0]).toMatchObject({
    children: [{ kind: "blocked", src: "" }],
  });
});
it.each([
  "",
  "NaN",
  "Infinity",
  "-2",
  "2e8",
  "23%",
  "1,200",
  "$5",
  "4–5",
  "4 / 5",
  "3.0 kg",
  "0x4",
  "1 2",
  "⁴",
  "1.2.3",
  "4<br>8",
])("keeps unsupported chart cells %s unplotted", (v) => {
  const doc = html(
    '<table data-chart="bar"><tr><th>Region</th><th>Length</th></tr><tr><td>East</td><td>' +
      v +
      "</td></tr></table>",
  );
  expect(doc.messages[0].blocks[0]).toMatchObject({ level: "partial" });
  expect(doc.diagnostics.map((d) => d.code)).toContain("chart-partial");
});
it("bounds pasted HTML and JSON before recursive conversion", () => {
  expect(() => html("<div>".repeat(150) + "deep" + "</div>".repeat(150))).toThrow(InputLimitError);
  expect(() =>
    text(
      '{"format":"chat-exportable/conversation","schemaVersion":2,"extra":' +
        "[".repeat(150) +
        "0" +
        "]".repeat(150) +
        "}",
    ),
  ).toThrow(InputLimitError);
});
it("keeps unknown state and explicit empty roles distinct", () => {
  const doc = html(
    '<div data-message-author-role="user"></div><div data-message-author-role="assistant"><input type="range"></div>',
  );
  expect(doc.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(doc.diagnostics.map((d) => d.code)).toEqual(
    expect.arrayContaining(["empty-message", "snapshot-partial"]),
  );
  expect(conversationToPlainText(doc)).not.toContain("50");
});
it("keeps diagram geometry closed across offline export and JSON import", async () => {
  const doc = html(
    '<svg viewBox="0 0 100 100"><text x="10">Label</text><circle cx="20" cy="20" r="5"/></svg>',
  );
  const json = conversationToJson(doc);
  expect(text(json).messages).toEqual(doc.messages);
  const payload = JSON.parse(json);
  payload.conversation.messages[0].blocks[0].geometry = JSON.stringify({
    tag: "svg",
    attrs: [["onload", "alert(1)"]],
    children: [],
  });
  expect(() => parseConversationJson(JSON.stringify(payload))).toThrow(/safe diagram/);
  const result = await buildOfflineHtml(doc, { locale: "en" });
  expect(result.html).toContain("<circle");
  expect(result.html).not.toContain("<script");
  expect(conversationToMarkdown(doc)).toContain("Label");
});
it("protects code, literal paths and normal prose", () => {
  const doc = text(
    "# Notes\n\n" +
      "~~~tex\n" +
      String.raw`\\(x\\)` +
      "\n~~~\n\n" +
      "C:\\Users\\me\\file.txt and " +
      String.fromCharCode(96) +
      "\\[code\\]" +
      String.fromCharCode(96),
  );
  expect(doc.stats.mathCount).toBe(0);
  expect(conversationToPlainText(doc)).toContain("C:\\Users\\me\\file.txt");
});
it("retains prose braces and excludes keyframes", () => {
  const doc = text(
    "# Diagram\n\n#chatgpt-mermaid-a{font-family:Arial;}@keyframes dash{to{opacity:1}}#chatgpt-mermaid-a .node{fill:red;}Label {A}",
  );
  expect(conversationToPlainText(doc)).toBe("Diagram\n\nLabel {A}");
});
it("preserves version one JSON and rejects prototype keys", () => {
  const doc = text("# Plain");
  const payload = conversationToJson(doc).replace(
    '"irVersion": 1',
    '"irVersion": 1, "__proto__":{"polluted":true}',
  );
  expect(parseConversationJson(payload).schemaVersion).toBe(1);
  expect(text(payload).messages).toEqual(doc.messages);
  expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
});

it("limits ARIA snapshots to visible content without reviving skipped controls or code", () => {
  const doc = html(
    '<div role="slider" aria-valuenow="23">Position</div>' +
      '<input type="hidden" role="slider" value="private-field">' +
      '<input type="password" role="slider" value="private-secret">' +
      '<style role="slider">.private-class{color:red}</style>',
  );
  expect(conversationToPlainText(doc)).toContain("23");
  expect(conversationToPlainText(doc)).not.toContain("private");
});
