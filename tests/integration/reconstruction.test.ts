import { it, expect } from "vitest";
import { reconstruct } from "../../src/core/reconstruction";
import { buildConversation } from "../../src/core/conversation";
import { conversationToJson, parseConversationJson } from "../../src/core/serialize/toJson";
it("uses bounded competing candidates and keeps raw spacing in schema 4", () => {
  const source = "Name\tUnit\nWest\t34\nEast\t21";
  const r = reconstruct(source);
  expect(r.candidates.length).toBeGreaterThan(1);
  expect(r.selected?.shape.columns).toBe(2);
  const doc = buildConversation({ text: source, html: "" }).conversation;
  const loaded = parseConversationJson(conversationToJson(doc)).conversation;
  expect(loaded.messages[0].blocks[0]).toMatchObject({ source, rule: "adaptive-aligned@1" });
});
it("keeps explicit direction, and never creates edges between unconnected tiers", () => {
  const r = reconstruct("Fence ↔ Well\nWell ← Gate");
  expect(r.selected?.shape.edges[1].from).toBe("Gate");
  expect(r.selected?.shape.edges[0].both).toBe(true);
  const original =
    "Harbor\nDaily ledger\nWarehouse\nred · blue · gold\nnets\nropes\nsacks\ncrates\nCustoms\nweight · tax · seal";
  const guessed = reconstruct(original);
  expect(guessed.selected).toBeUndefined();
  expect(guessed.candidates[0].shape.edges).toEqual([]);
  const confirmed = reconstruct(original, { columns: 2, connectors: ["↓", "↕", "↓"] });
  expect(confirmed.selected?.shape.edges.length).toBe(3);
  expect(reconstruct(original, { columns: 7 }).selected).toBeUndefined();
});
it("rejects inconsistent units, unsafe percentages, dangling edges and unobserved functions", () => {
  for (const text of [
    "A\n1 kg\nB\n2 ml",
    "A\n130%\nB\n20%",
    "A → B\nB ↔",
    "slider [0..15]\nout = ?",
    "\\frac{a}{b",
  ])
    expect(reconstruct(text).selected).toBeUndefined();
});
it("preserves numeric labels and tree parents", () => {
  expect(reconstruct("One\n5 kg\nTwo\n7 kg").selected?.shape.points[1]).toEqual({
    label: "Two",
    value: 7,
    unit: "kg",
  });
  expect(reconstruct("Forest\n  Trees\n    Pine\n  Moss").selected?.shape.parents).toEqual([
    -1, 0, 1, 0,
  ]);
});
