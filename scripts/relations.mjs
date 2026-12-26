import assert from "node:assert/strict";
import { reconstruct } from "../src/core/reconstruction.ts";
// Independent expectations for endpoint, direction, parent and numeric relationships.
export function relations(rows) {
  const expected = [
    [
      2,
      [
        ["Harbor", "Wharf", true],
        ["Wharf", "Store", false],
        ["Store", "Shop", false],
      ],
    ],
    [
      3,
      [
        ["Intake", "Atlas", true],
        ["Atlas", "Maps | Photos | Notes", false],
        ["Maps | Photos | Notes", "Studio", false],
      ],
    ],
  ];
  let nodes = 0,
    edges = 0,
    points = 0;
  const get = (i) => reconstruct(rows[i][1]).selected.shape;
  for (const [i, list] of expected) {
    const graph = get(i).edges;
    assert.deepEqual(
      graph.map((e) => [e.from, e.to, e.both]),
      list,
    );
    nodes += new Set(graph.flatMap((e) => [e.from, e.to])).size;
    edges += graph.length;
  }
  assert.deepEqual(get(4).parents, [-1, 0, 1, 1, 0]);
  for (const [i, values] of [
    [5, [15, 20, 7]],
    [6, [10, 60, 30]],
    [7, [35, 65]],
  ]) {
    assert.deepEqual(
      get(i).points.map((p) => p.value),
      values,
    );
    points += values.length;
  }
  // Compare observed tag forests with and without row containers in an inert DOM.
  const flatten = (html) => {
    const root = new DOMParser().parseFromString(html, "text/html").body;
    return { tags: [...root.querySelectorAll("*")].map((e) => e.tagName), text: root.textContent };
  };
  const intact = flatten(
    "<section><div><b>A</b><b>B</b></div><div><b>C</b><b>D</b></div></section>",
  );
  const flat = flatten("<section><b>A</b><b>B</b><b>C</b><b>D</b></section>");
  assert.equal(intact.text, flat.text);
  assert.equal(intact.tags.length - flat.tags.length, 2);
  return { nodes, edges, points, parents: 5, lostContainers: 2 };
}
