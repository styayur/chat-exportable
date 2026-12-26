// CLI-only hypotheses. No evaluated user expression, no online fitting.
export function transitionTable(samples) {
  if (samples.length < 6 || samples.length > 256) return null;
  const states = new Map();
  for (const [from, input, to] of samples) {
    const key = JSON.stringify([from, input]);
    const seen = states.get(key);
    if (seen && to !== seen.to) return null;
    states.set(key, { to, n: 1 + (seen?.n ?? 0) });
  }
  return states.size >= 2 && [...states.values()].every((x) => x.n >= 2) ? states : null;
}
export function fit(points) {
  if (
    points.length < 6 ||
    points.length > 128 ||
    points.some(([x, y]) => ![x, y].every(Number.isFinite)) ||
    new Set(points.map((p) => p[0])).size !== points.length
  )
    return [];
  const train = points.slice(0, -2);
  const avg = (f) => train.reduce((sum, [x, y]) => sum + f(x, y), 0) / train.length;
  // Search a small symbolic basis. Hold back the final two observations.
  return [1, 2, 3].flatMap((power) => {
    const m = avg((x) => x ** power),
      b = avg((_, y) => y);
    const v = avg((x) => (x ** power - m) ** 2);
    if (!v) return [];
    const slope = avg((x, y) => (x ** power - m) * (y - b)) / v;
    const intercept = b - slope * m;
    if (!points.every(([x, y]) => Math.abs(intercept + slope * x ** power - y) < 1e-8)) return [];
    return [{ power, slope, intercept, status: "INFERRED" }];
  });
}
export function interpolate(points, x) {
  if (
    points.length < 4 ||
    points.length > 128 ||
    points.some(([a, b], i) => !Number.isFinite(a + b) || (i && a <= points[i - 1][0]))
  )
    return;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1],
      [c, d] = points[i];
    if (a <= x && x <= c) return b + ((d - b) * (x - a)) / (c - a);
  }
}
// Single-link density grouping of observed horizontal coordinates (minPts=2).
export function tracks(xs, epsilon) {
  const groups = [];
  for (const x of [...xs].sort((a, b) => a - b)) {
    const current = groups.at(-1);
    if (!current || x - current.at(-1) > epsilon) groups.push([x]);
    else current.push(x);
  }
  return groups.filter((g) => g.length > 1).map((g) => g.reduce((a, b) => a + b) / g.length);
}
export function labExperiments(assert) {
  const fitCases = [
    [
      [1, 2],
      [2, 4],
    ],
    Array.from({ length: 8 }, (_, x) => [x, 2 * x * x + 1]),
    Array.from({ length: 8 }, (_, x) => [x, 2 * x + (x === 7 ? 1 : 0)]),
  ];
  const fits = fitCases.map(fit);
  assert.deepEqual(
    fits.map((x) => x.length),
    [0, 1, 0],
  );
  assert.equal(fits[1][0].power, 2);
  const repeated = Array.from({ length: 6 }, (_, i) => [i % 2, "flip", 1 - (i % 2)]);
  assert.equal(transitionTable(repeated).size, 2);
  assert.equal(transitionTable([...repeated, [0, "flip", 0]]), null);
  assert.equal(
    interpolate(
      [
        [0, 0],
        [1, 2],
        [3, 4],
        [6, 8],
      ],
      2,
    ),
    3,
  );
  assert.equal(
    interpolate(
      [
        [0, 0],
        [1, 2],
        [3, 4],
        [6, 8],
      ],
      7,
    ),
    undefined,
  );
  const clusters = tracks([10, 40, 39, 71, 12, 70, 11, 900], 3);
  assert.equal(clusters.length, 3);
  return { fits, clusters, automatonStates: 2 };
}
