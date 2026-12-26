import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const read = (path) => readFileSync(path, "utf8");
const run = (n, args = []) =>
  JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "scripts/cfb" + n + ".mjs", ...args], {
      encoding: "utf8",
    }),
  );
const expected = JSON.parse(read("docs/cfb-v3.json")).public;
const third = run(3);
assert.deepEqual(third, expected);
const fourth = run(4);
assert.deepEqual(fourth, JSON.parse(read("docs/cfb-v4.json")));
const summary = (rows) => {
  const counts = {};
  for (const row of rows) {
    assert(row.ok);
    counts[row.category] = (counts[row.category] ?? 0) + 1;
  }
  return counts;
};
for (const [n, rows] of [
  [3, third.results],
  [4, fourth.rows],
]) {
  const metrics = summary(rows);
  const statement =
    "CFB v" +
    n +
    " public " +
    rows.length +
    "/" +
    rows.length +
    " · " +
    Object.entries(metrics)
      .map(([k, v]) => k + " " + v)
      .join(", ");
  assert(read("docs/cfb-v" + n + ".md").includes(statement), statement);
  console.log(statement);
}
if (process.argv.length > 2) {
  const archived = process.argv[2] === "--records";
  const loadPrivate = (n) =>
    archived ? JSON.parse(read(process.argv[n])) : run(n, process.argv.slice(2));
  if (archived) {
    assert.equal(process.argv.length, 5);
    console.log("Rechecking archived private results without reading source files");
  }
  const privateRun = loadPrivate(3);
  const privateRows = privateRun.results.filter((r) => r.category === "realMarkdown");
  assert.deepEqual(
    privateRun.results.filter((r) => r.category !== "realMarkdown"),
    third.results,
  );
  assert.equal(new Set(privateRun.privateInputs.map((r) => r.id)).size, 3);
  assert.equal(privateRows.length, 40);
  assert.equal(privateRows.filter((r) => r.test === "linkRetention").length, 18);
  assert.equal(privateRows.filter((r) => r.test.startsWith("Fe3C")).length, 4);
  console.log(summary(privateRows));
  const local = loadPrivate(4).rows;
  const authorized = local.filter((r) => r.category === "authorizedMarkdown");
  assert.deepEqual(
    local.filter((r) => r.category !== "authorizedMarkdown"),
    fourth.rows,
  );
  assert.equal(authorized.length, 9);
  for (const { id } of privateRun.privateInputs)
    assert.deepEqual(
      authorized.filter((r) => r.id.startsWith(id + "-")).map((r) => r.id.slice(id.length + 1)),
      ["identity", "refs", "headings"],
    );
  console.log(summary(authorized));
}
