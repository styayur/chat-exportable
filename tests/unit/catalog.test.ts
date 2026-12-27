import { expect, it } from "vitest";
import { buildFilter, candidate, usable } from "../../src/core/catalog";
it("never filters a real Unicode substring and detects damaged filters", () => {
  const text = "Café A𐀀Z 中英搜索 and 123 🎈";
  const filter = buildFilter(text);
  expect(usable(filter)).toBe(true);
  for (let i = 0; i < text.length; i++)
    for (let j = i + 1; j <= text.length; j++)
      expect(candidate(filter, [text.slice(i, j).toLowerCase()])).toBe(true);
  filter.bits[0] ^= 1;
  expect(usable(filter)).toBe(false);
});
