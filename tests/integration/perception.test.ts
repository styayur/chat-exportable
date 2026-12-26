import { it, expect } from "vitest";
import { detectLoss, perceive } from "../../src/core/perception";
import { buildConversation } from "../../src/core/conversation";
it("locates typed evidence without moving the original content", () => {
  const text = "A\tB\nC\tD\nE\tF";
  const doc = buildConversation({ text, html: "" }, { recoverLayout: false }).conversation;
  expect(perceive(doc.messages)[0]).toMatchObject({
    message: 0,
    block: 0,
    original: text,
    findings: [{ type: "GridCollapse" }, { type: "LayoutCollapse" }],
  });
  expect(doc.diagnostics.some((x) => x.code === "loss-GridCollapse")).toBe(true);
});
it("bounds inspection, supports registry substitution and protects literal blocks", () => {
  expect(
    detectLoss("x".repeat(9000), {
      bad: () => {
        throw Error();
      },
    }),
  ).toEqual([]);
  expect(
    detectLoss("A\nB", { custom: (_, emit) => emit("MediaLoss", "test", "inspect", 0.9) })[0]
      .confidence,
  ).toBe(0.9);
  expect(perceive([{ blocks: [{ type: "code", code: "A → B\nB → C" }] }])).toEqual([]);
  for (let i = 0; i < 100; i++) expect(detectLoss("x".repeat(i) + "\nmidnight\nsun")).toEqual([]);
});
