import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
const dom = new JSDOM("<!doctype html>", { url: "http://localhost/" });
for (const key of [
  "window",
  "document",
  "DOMParser",
  "Node",
  "Element",
  "HTMLElement",
  "NodeFilter",
])
  globalThis[key] = dom.window[key];
const { buildConversation } = await import("../src/core/conversation.ts");
const { blocksToPlainText, walkBlocks } = await import("../src/core/ir.ts");
const { conversationToJson } = await import("../src/core/serialize/toJson.ts");
const { renderMathToHtml } = await import("../src/render/math.ts");
const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const manifest = load("tests/cfb/manifest.json");
const metrics = {},
  failures = {};
const parse = (input) => buildConversation({ html: "", text: "", ...input }).conversation;
const compact = (s) => s.replace(/[\s\u200b-\u200d\ufeff]/g, "");
const check = (name, ok, id) => {
  metrics[name] ??= { pass: 0, total: 0 };
  const m = metrics[name];
  m.total++;
  if (ok) m.pass++;
  else {
    failures[name] ??= [];
    failures[name].push(id);
  }
};
const examples = load("tests/cfb/expected.json");
if (hash("tests/cfb/expected.json") !== manifest.synthetic.sha256) throw Error("Fixture changed");
for (const [id, c] of examples.entries()) {
  let doc;
  try {
    doc = parse(c.input);
  } catch {
    check("recognition", false, id);
    check("roundtrip", false, id);
    if (c.loss) check("declaredLoss", false, id);
    if (c.tex) check("math", false, id);
    if (c.text) check("text", false, id);
    continue;
  }
  const blocks = [];
  for (const m of doc.messages) walkBlocks(m.blocks, (b) => blocks.push(b));
  const kinds = blocks.filter((b) => b.type === "semantic").map((b) => b.kind);
  check("recognition", isDeepStrictEqual(kinds, c.kinds ?? []), id);
  for (const [i, k] of kinds.entries()) check("precision", k === c.kinds?.[i], id);
  if (c.text)
    check(
      "text",
      isDeepStrictEqual(
        doc.messages.map((m) => compact(blocksToPlainText(m.blocks))),
        c.text,
      ),
      id,
    );
  if (c.roles)
    check(
      "roles",
      isDeepStrictEqual(
        doc.messages.map((m) => m.role),
        c.roles,
      ),
      id,
    );
  if (c.table) {
    const matrix = blocks
      .find((b) => b.type === "table")
      ?.rows.map((r) => r.cells.map((cell) => blocksToPlainText(cell.blocks)));
    check("table", isDeepStrictEqual(matrix, c.table), id);
    if (c.kinds)
      for (const [r, row] of c.table.entries())
        for (const [s, v] of row.entries())
          if (r && s)
            check(
              "chart",
              kinds[0] === c.kinds[0] &&
                matrix?.[r]?.[s] === v &&
                matrix[r][0] === row[0] &&
                matrix[0][s] === c.table[0][s],
              id,
            );
  }
  if (c.tex) {
    const b = blocks[0],
      formula = b.type === "math" ? b : b.children?.[0];
    check("math", formula?.tex === c.tex && renderMathToHtml(c.tex, b.type === "math").ok, id);
  }
  if (c.loss)
    check(
      "declaredLoss",
      doc.diagnostics.some((d) => d.code === c.loss),
      id,
    );
  check(
    "roundtrip",
    isDeepStrictEqual(parse({ text: conversationToJson(doc) }).messages, doc.messages),
    id,
  );
}
const gated = Object.keys(failures).length === 0;
if (process.env.CFB_SPEC) {
  const spec = process.env.CFB_SPEC;
  if (hash(spec) !== manifest.standards.sha256) throw Error("Unexpected CommonMark digest");
  for (const { example, markdown, html } of load(spec)) {
    const fragment = JSDOM.fragment(html);
    const ref = compact(fragment.textContent);
    let result = "";
    try {
      result = compact(
        parse({ text: markdown })
          .messages.map((m) => blocksToPlainText(m.blocks))
          .join(""),
      );
    } catch {}
    check("commonMarkVisibleText", result === ref, example);
  }
}
if (process.env.CFB_WILD) {
  const path = process.env.CFB_WILD;
  if (hash(path) !== manifest.datasets.sha256) throw Error("Unexpected dataset digest");
  const escapeHtml = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const seen = new Set();
  for (const [id, rows] of load(path).entries()) {
    const key = JSON.stringify(rows);
    if (seen.has(key)) continue;
    seen.add(key);
    const html = rows
      .map(
        (m) =>
          '<section data-message-author-role="' +
          (/^(user|assistant)$/.test(m.role) ? m.role : "unknown") +
          '"><p>' +
          escapeHtml(m.content) +
          "</p></section>",
      )
      .join("");
    let messages = [];
    try {
      messages = parse({ html }).messages;
    } catch {}
    for (const [i, m] of rows.entries()) {
      const msg = messages[i],
        ix = id + "." + i;
      check("wildMessages", !!msg, ix);
      check("wildRoles", msg?.role === m.role, ix);
      check("wildText", !!msg && compact(blocksToPlainText(msg.blocks)) === compact(m.content), ix);
    }
  }
  metrics.uniqueWildConversations = seen.size;
}
console.log(JSON.stringify({ version: 1, gated, metrics, failures }));
if (!gated) process.exitCode = 1;
