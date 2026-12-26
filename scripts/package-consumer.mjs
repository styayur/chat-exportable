import { mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "ce-consumer-"));
const pkg = resolve(process.argv[2] ?? "sdk-dist");
const npm = (...args) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: dir,
    encoding: "utf8",
  });
try {
  await writeFile(join(dir, "package.json"), '{"private":true,"type":"module"}');
  const [{ filename }] = JSON.parse(npm("pack", pkg, "--json", "--ignore-scripts"));
  npm("install", "--ignore-scripts", "--no-audit", "--prefer-offline", "./" + filename);
  const run = (...args) => execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
  const root = "node_modules/chat-exportable/";
  await copyFile("tests/fixtures/consonance.html", join(dir, "sample.html"));
  await copyFile("tests/fixtures/reanimation.md", join(dir, "sample.md"));
  const files = run(root + "cli.mjs", "--format", "json", "sample.html", "sample.md")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s).path);
  assert.equal(files.length, 2);
  assert.match(run(root + "reader.mjs", files[0]), /Spatial Cognition/);
  assert.match(run(root + "reader.mjs", files[1]), /V = 24/);
  const example =
    'import {validate,connections, type Layout, type Component} from "chat-exportable";\nexport function read(text:string){const doc=validate(text);const layouts:Layout[]=[];const forms:Component[]=[];for(const m of doc.messages)for(const b of m.blocks)if(b.type==="semantic"){if(b.layout)layouts.push(b.layout);if(b.interaction?.version===2)forms.push(b.interaction)}return {layouts,forms,links:connections(doc)}}';
  await writeFile(join(dir, "consumer.mts"), example);
  run(
    resolve("node_modules/typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--module",
    "nodenext",
    "--target",
    "es2022",
    "consumer.mts",
  );
  assert.equal(JSON.parse(await readFile(files[0], "utf8")).schemaVersion, 4);
  console.log(filename, "independent package, typed consumer, CLI batch, reader passed");
} finally {
  await rm(dir, { recursive: true, force: true });
}
