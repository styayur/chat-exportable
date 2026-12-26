import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as sdk from "../sdk-dist/node.mjs";
const root = resolve(process.argv[2]);
const read = (path) => readFileSync(path, "utf8");
const v = JSON.parse(read(resolve(root, "sdk/package.json"))).version;
const old = await import(pathToFileURL(resolve(root, "sdk/index.js")));
const names = Object.keys(old);
assert.deepEqual(
  names.filter((k) => !(k in sdk) || typeof old[k] !== typeof sdk[k]),
  [],
);
const fixture = (f) => read("tests/fixtures/" + f);
const files = [read(resolve(root, "chat-exportable-" + v + "-layout.json"))];
for (const raw of [
  fixture("reanimation.md"),
  { html: fixture("fidelity.html"), text: "" },
  "Key\tValue\nOne\t1\nTwo\t2",
  fixture("empiria.md"),
  { html: JSON.parse(read("tests/cfb/held-out-v6.json")).html, text: "" },
]) {
  files.push(old.exportJSON(old.parse(raw)));
}
for (const input of files) {
  const doc = sdk.validate(input);
  const ref = old.validate(input);
  assert.deepEqual(doc.messages, ref.messages);
  assert.deepEqual(sdk.validate(sdk.exportJSON(doc)).messages, ref.messages);
  assert.deepEqual(old.validate(sdk.exportJSON(doc)).messages, ref.messages);
  assert(sdk.exportMarkdown(doc).trim());
  for (const interactive of [false, true]) {
    if(interactive && !sdk.nodeEntries(doc).some(e=>!!e.node.interaction)){
      await assert.rejects(sdk.exportHTML(doc,{interactive}),/No recovered interactions/);
      continue;
    }
    const { html } = await sdk.exportHTML(doc, { interactive });
    assert(html.includes("Content-Security-Policy"));
    assert.equal(
      /<script\b/i.test(html),
      interactive && sdk.nodeEntries(doc).some((e) => !!e.node.interaction),
    );
  }
}
console.log(
  JSON.stringify({
    version: v,
    exports: names.length,
    roundtrips: files.length,
    exportChecks: files.length * 2,
  }),
);
