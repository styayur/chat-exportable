import { cpus, totalmem } from "node:os";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  acquire,
  importCEA,
  exportCEA,
  exportJSON,
  splitExport,
  validate,
  editMessage,
  componentGraph,
} from "../sdk-dist/node.mjs";

const env = {
  node: process.version,
  os: process.platform,
  cpu: cpus()[0].model,
  memory: totalmem(),
};
const source = {
  text: Array.from(
    { length: 1250 },
    (_, i) =>
      (i % 2 ? "Assistant" : "User") + ": " + i + " " + ("Sample 段落 " + i + " ").repeat(28),
  ).join("\n"),
  html: "",
};
const start = performance.now();
const doc = acquire(source).conversation;
const parsed = performance.now();
assert.equal(doc.messages.length, 1250);
const bytes = await exportCEA(doc, { includeOriginal: true });
const written = performance.now();
const round = await importCEA(bytes);
const read = performance.now();
assert.deepEqual(round.result.conversation.messages, doc.messages);
assert.deepEqual(round.raw, source);
const graph = componentGraph(doc);
const size = graph.nodes.length;
const sample = Array.from({ length: 100 }, (_, i) => ({
  name: "Sample " + i,
  chat_messages: [
    { sender: "human", text: "Synthetic prompt " + i },
    { sender: "assistant", text: "## Response\n\nSynthetic export **" + i + "**" },
  ],
}));
const list = JSON.stringify(sample);
const begin = performance.now();
const jobs = splitExport(list);
for (const raw of jobs) {
  const current = acquire(raw).conversation;
  assert.equal(validate(exportJSON(current)).messages.length, 2);
}
const duration = performance.now() - begin;
let work = acquire(jobs[0]).conversation;
const heap = [];
const loop = performance.now();
const rounds = 1000;
for (let i = 1; i <= rounds; i++) {
  work = editMessage(work, 0, "user", "Revision " + i, "Synthetic " + i);
  if (i % 100 === 0) {
    assert.equal(validate(exportJSON(work)).messages.length, 2);
    global.gc?.();
    heap.push(process.memoryUsage().heapUsed);
  }
}
console.log(
  "JSON_RESULT " +
    JSON.stringify({
      env,
      peakRssKiB: process.resourceUsage().maxRSS,
      version: JSON.parse(readFileSync("package.json")).version,
      provenance: "synthetic",
      capturedAt: null,
      large: {
        turns: doc.messages.length,
        sourceBytes: Buffer.byteLength(source.text),
        nodes: size,
        parseMs: parsed - start,
        writeMs: written - parsed,
        readMs: read - written,
        zipBytes: bytes.length,
      },
      batch: { inputs: jobs.length, bytes: Buffer.byteLength(list), durationMs: duration },
      commands: { rounds, durationMs: performance.now() - loop, heap },
    }),
);
