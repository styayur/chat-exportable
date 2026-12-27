import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { cpus, platform } from "node:os";
const dir = resolve(process.argv[2] ?? "sdk-dist");
const sdk = await import(pathToFileURL(join(dir, "node.mjs")));
const tmp = await mkdtemp(join(tmpdir(), "ce-validation-"));
const source = await readFile("tests/fixtures/empiria.md", "utf8");
const cli = (mode, ...files) =>
  execFileSync(
    process.execPath,
    [join(dir, "cli.mjs"), "--out", tmp, "--format", mode, ...files.map((f) => join(tmp, f))],
    { stdio: "pipe", encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
try {
  const lit = await import(pathToFileURL(join(dir, "literature.mjs")));
  const sourceRef = { doi: "10.1000/example", title: "A reading" };
  assert.match(lit.metadataRequest("crossref", sourceRef.doi), /10\.1000%2Fexample/);
  assert.throws(() => lit.compareMetadata(sourceRef, { DOI: "10.1000/other" }));
  assert.equal(
    lit.compareMetadata(sourceRef, { DOI: sourceRef.doi, title: "External" }).candidate.title,
    "External",
  );
  assert.equal(sourceRef.title, "A reading");
  assert.match(lit.bibliography([sourceRef], "ris"), /DO {2}- 10\.1000/);
  assert.match(lit.bibliography([sourceRef], "bibtex"), /@misc/);
  assert.throws(() => lit.bibliography([{ title: "}\\input{foo}" }], "bibtex"));
  const doc = sdk.parse(source);
  const transported = sdk.validate(sdk.exportJSON(doc));
  assert.deepEqual(sdk.identity(doc), sdk.identity(transported));
  assert.deepEqual(
    sdk.analyze(transported).metrics.map((g) => g.rows.length),
    [4, 3],
  );
  assert.equal(sdk.evaluateInteraction(sdk.formulas("range x 0 1 1 0\ny=x+1"), { x: 1 }).y, 2);
  const target = sdk.nodeEntries(doc).find((n) => n.kind === "heading");
  assert.equal(
    sdk.applyTransaction(doc, {
      type: "updateHeading",
      id: target.id,
      level: 2,
      revision: 0,
      origin: "user",
    }).after.messages[0].blocks[0].level,
    2,
  );
  await writeFile(join(tmp, "sample.md"), source);
  await writeFile(
    join(tmp, "sample.html"),
    '<p onclick="bad()">sample</p><script>bad()</script><img src="https://example.org/p">',
  );
  await writeFile(join(tmp, "sample.json"), sdk.exportJSON(doc));
  await writeFile(join(tmp, "broken.json"), '{"format":"chat-exportable/conversation"}');
  const begin = performance.now(),
    files = ["sample.md", "sample.html", "sample.json"];
  const reports = cli("report", ...files);
  const batchMs = performance.now() - begin;
  assert.equal(reports.length, 3);
  assert.equal(reports[0].missing, 2);
  assert.throws(() => cli("report", "sample.md"));
  assert.throws(() => cli("json", "broken.json"));
  const json = cli("json", "sample.html")[0];
  const result = sdk.validate(await readFile(json.path, "utf8"));
  assert.equal(result.stats.imageCount, 1);
  assert.equal(cli("markdown", "sample.json")[0].snapshotOnly, true);
  const [cea] = cli("cea", "sample.json");
  const [verified] = cli("report", "sample.json.cea.cea");
  for (const result of cli("validate", "sample.json", "sample.json.cea.cea"))
    assert.equal(JSON.parse(await readFile(result.path, "utf8")).valid, true);
  assert.throws(() => cli("validate", "broken.json"));
  const [graph] = cli("graph", "sample.json");
  assert(JSON.parse(await readFile(graph.path, "utf8")).nodes.length);
  const [migrated] = cli("migrate", "sample.json.cea.cea");
  assert.deepEqual(await readFile(migrated.path), await readFile(cea.path));
  const [book] = cli("epub", "sample.json");
  assert.equal((await readFile(book.path)).subarray(38, 58).toString(), "application/epub+zip");
  assert.equal(verified.missing, reports[0].missing);
  const [bundle] = cli("bundle", "sample.json.cea.cea");
  assert.equal((await readFile(bundle.path)).readUInt32LE(0), 0x04034b50);
  const word = cli("docx", "sample.json")[0];
  assert.equal(word.snapshotOnly, true);
  assert.equal((await readFile(word.path)).readUInt32LE(0), 0x04034b50);
  const [archive, html] = cli("archive", "sample.md", "sample.html");
  const [interactive] = cli("interactive", "sample.json");
  assert.equal(await readFile(join(tmp, "sample.md"), "utf8"), source);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ offline: true });
    const leaks = [];
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) leaks.push(r.url());
    });
    for (const row of [archive, html, interactive]) {
      await page.goto(pathToFileURL(row.path).href);
      assert.equal(await page.locator("script").count(), Number(row === interactive));
      assert.equal(await page.locator("iframe,form,object,[onclick],img[src^=http]").count(), 0);
      assert.match(
        await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content"),
        /default-src 'none'/,
      );
    }
    const slider = page.locator(".ce-interaction input").first();
    await slider.press("End");
    assert.equal(await slider.inputValue(), "2");
    assert.deepEqual(leaks, []);
    console.log(
      JSON.stringify({
        ok: true,
        node: process.version,
        platform: platform(),
        cpu: cpus()[0].model,
        browser: browser.version(),
        batchMs,
        bytes: reports.map((r) => r.bytes),
        files: files.length,
        formats: 12,
        network: leaks.length,
      }),
    );
  } finally {
    await browser.close();
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
