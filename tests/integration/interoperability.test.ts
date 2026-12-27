import { expect, it } from "vitest";
import { fixture } from "../helpers";
import { buildConversation } from "../../src/core/conversation";
import { componentGraph } from "../../src/core/graph";
import { buildOfflineHtml } from "../../src/export/exportHtml";
import { conversationToJson, parseConversationJson } from "../../src/core/serialize/toJson";
import { createDiagram } from "../../src/core/geometry";

const sample = () => buildConversation({ html: fixture("relations.html"), text: "" }).conversation;
it("preserves six explicit labels, keyed colors, local clips and compact media across IR and archive", async () => {
  const doc = sample();
  const graph = componentGraph(doc);
  expect(graph.nodes.filter((n) => n.kind === "mark").map((n) => n.value)).toEqual([
    "10 KB · 8.6 ms",
    "100 KB · 33.2 ms",
    "1 MB · 313.2 ms",
    "10 KB · 8.4 ms",
    "100 KB · 34.5 ms",
    "1 MB · 334.8 ms",
  ]);
  expect(graph.edges.filter((e) => e.type === "visual").map((e) => e.label)).toEqual([
    ...Array(3).fill("#3677de"),
    ...Array(3).fill("#15996c"),
  ]);
  expect(parseConversationJson(conversationToJson(doc)).conversation.messages).toEqual(
    doc.messages,
  );
  const page = new DOMParser().parseFromString((await buildOfflineHtml(doc)).html, "text/html");
  expect(page.querySelectorAll(".ce-chart-frame svg g rect")).toHaveLength(6);
  expect(
    page.querySelectorAll(
      ".ce-media-entry cite a,.ce-media-entry a[href$=city],.ce-media-entry a[href$=coast]",
    ),
  ).toHaveLength(2);
  expect(page.querySelectorAll(".ce-legend .ce-swatch")).toHaveLength(2);
  expect(page.querySelector("g[clip-path]")?.getAttribute("clip-path")).toBe(
    "url(#" + page.querySelector("clipPath")?.id + ")",
  );
  expect(page.querySelector("g[fill-opacity]")?.getAttribute("fill-opacity")).toBe("0.95");
  expect(page.querySelector("script,img[src^=http]")).toBeNull();
});
it("refuses nonlocal or unresolved clips and malformed JSON attribute lists", () => {
  for (const attrs of [
    [["clip-path", "url(#other)"]],
    [["clip-path", "url(https://example.org)"]],
    [["style", "fill:red"]],
    [["fill", "url(#bad)"]],
    ["onload"],
  ]) {
    expect(
      createDiagram(document, JSON.stringify({ tag: "svg", children: [], attrs })),
    ).toBeUndefined();
  }
});
