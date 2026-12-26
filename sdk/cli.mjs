#!/usr/bin/env node
import { readFile, writeFile, mkdir, lstat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import {
  parse,
  validate,
  exportHTML,
  exportJSON,
  exportMarkdown,
  exportDOCX,
  analyze,
  LIMITS,
} from "./node.mjs";
const formats = new Map([
  ["archive", "html"],
  ["interactive", "html"],
  ["json", "json"],
  ["markdown", "md"],
  ["docx", "docx"],
  ["report", "json"],
]);
const args = process.argv.slice(2);
let out = "ce-output",
  format = "report";
const inputs = [];
while (args.length) {
  const arg = args.shift();
  if (arg === "--out") out = args.shift();
  else if (arg === "--format") format = args.shift();
  else if (arg === "--") {
    inputs.push(...args);
    break;
  } else if (arg.startsWith("-")) throw Error("Unknown option");
  else inputs.push(arg);
}
if (!inputs.length || !formats.has(format) || !out)
  throw Error(
    "Usage: chat-exportable --format archive|interactive|markdown|docx|json|report --out DIR FILE...",
  );
function local(p) {
  if (/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(p) || /:/.test(p.replace(/^[a-z]:[\\/]/i, "")))
    throw Error("Local files only");
  return resolve(p);
}
const target = local(out);
await mkdir(target, { recursive: true });
if ((await lstat(target)).isSymbolicLink()) throw Error("Refusing linked output directory");
for (const input of inputs) {
  try {
    const file = local(input),
      ext = extname(file).toLowerCase();
    const isHtml = [".htm", ".html"].includes(ext);
    if (!isHtml && ![".txt", ".md", ".markdown", ".json"].includes(ext))
      throw Error("Unsupported extension");
    const info = await lstat(file);
    if (!info.isFile() || info.size > (isHtml ? LIMITS.maxHtmlChars : LIMITS.maxTextChars) * 4)
      throw Error("File type or size limit");
    const data = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(file));
    const doc = ext === ".json" ? validate(data) : parse(isHtml ? { html: data, text: "" } : data);
    const analysis = analyze(doc);
    const issues = doc.diagnostics.slice();
    let content;
    if (format === "archive" || format === "interactive") {
      const result = await exportHTML(doc, { interactive: format === "interactive" });
      content = result.html;
      issues.push(...result.issues);
    } else if (format === "json") content = exportJSON(doc);
    else if (format === "markdown") content = exportMarkdown(doc);
    else if (format === "docx") content = exportDOCX(doc);
    else content = JSON.stringify({ stats: doc.stats, analysis, issues, network: false }, null, 2);
    const path = join(target, basename(file) + "." + format + "." + formats.get(format));
    await writeFile(path, content, { flag: "wx" });
    console.log(
      JSON.stringify({
        path,
        format,
        bytes: Buffer.byteLength(content),
        references: analysis.references.length,
        missing: analysis.references.filter((r) => r.missing).length,
        unchecked: analysis.references.filter((r) => r.url).length,
        losses: issues.filter((d) => d.severity !== "info").map((d) => d.code),
        missingSourceLinks: analysis.missingCount,
        snapshotOnly: format === "docx" || format === "markdown" || format === "archive",
      }),
    );
  } catch (error) {
    console.error(JSON.stringify({ input, error: error.message }));
    process.exitCode = 1;
  }
}
