#!/usr/bin/env node
import { readFile, writeFile, mkdir, lstat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import {
  acquire,
  exportCEA,
  exportEPUB,
  componentGraph,
  migrateCEA,
  validate,
  importCEA,
  directoryArchive,
  selectDocument,
  redact,
  withImages,
  splitExport,
  exportHTML,
  exportJSON,
  exportMarkdown,
  exportDOCX,
  analyze,
  LIMITS,
} from "./node.mjs";
const formats = new Map([
  ["cea", "cea"],
  ["migrate", "cea"],
  ["graph", "json"],
  ["validate", "json"],
  ["epub", "epub"],
  ["bundle", "zip"],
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
let range = "",
  mask = false,
  original = false,
  compression = "store";
const inputs = [];
while (args.length) {
  const arg = args.shift();
  if (arg === "--out") out = args.shift();
  else if (arg === "--deflate") compression = "deflate";
  else if (arg === "--format") format = args.shift();
  else if (arg === "--range") {
    range = args.shift();
    if (!range) throw Error("Range missing");
  } else if (arg === "--redact") mask = true;
  else if (arg === "--include-original") original = true;
  else if (arg === "--") {
    inputs.push(...args);
    break;
  } else if (arg.startsWith("-")) throw Error("Unknown option");
  else inputs.push(arg);
}
if (!inputs.length || !formats.has(format) || !out)
  throw Error(
    "Usage: chat-exportable --format archive|interactive|markdown|docx|json|cea|bundle|report|graph|validate|migrate|epub [--deflate] [--range 1-3] [--redact] [--include-original] --out DIR FILE...",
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
    if (!isHtml && ![".txt", ".md", ".markdown", ".json", ".cea"].includes(ext))
      throw Error("Unsupported extension");
    const info = await lstat(file);
    if (
      !info.isFile() ||
      info.size > (ext === ".cea" ? LIMITS.maxArchiveBytes : LIMITS.maxFileBytes)
    )
      throw Error("File type or size limit");
    if (original && (mask || range)) throw Error("Original requires full document");
    const bytes = new Uint8Array(await readFile(file));
    if (format === "migrate" && (ext !== ".cea" || range || mask || original))
      throw Error("Migration requires a complete CEA and preserves all originals");
    if (format === "validate" && (![".cea", ".json"].includes(ext) || range || mask))
      throw Error("Expected native JSON or CEA");
    const archive = ext === ".cea" ? await importCEA(bytes) : undefined;
    const data = archive ? "" : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (format === "validate" && !archive) validate(data);
    const inputs =
      ext === ".json"
        ? splitExport(data)
        : [isHtml ? { html: data, text: "" } : { html: "", text: data }];
    for (const [index, raw] of inputs.entries()) {
      const current =
        archive?.result.conversation ??
        acquire(raw, { kind: ext === ".json" ? "json" : "auto" }).conversation;
      const selected = selectDocument(current, range);
      const assets = mask ? [] : (archive?.assets ?? []);
      const doc = mask
        ? redact(selected)
        : ["markdown", "docx", "archive", "interactive", "epub"].includes(format)
          ? withImages(selected, assets)
          : selected;
      const analysis = analyze(doc);
      const issues = doc.diagnostics.slice();
      let content;
      if (format === "migrate") content = await migrateCEA(bytes, compression);
      else if (format === "validate")
        content = JSON.stringify({ valid: true, format: ext, issues });
      else if (format === "graph") content = JSON.stringify(componentGraph(doc));
      else if (format === "epub") content = await exportEPUB(doc);
      else if (format === "archive" || format === "interactive") {
        const result = await exportHTML(doc, { assets, interactive: format === "interactive" });
        content = result.html;
        issues.push(...result.issues);
      } else if (format === "cea")
        content = await exportCEA(doc, { assets, includeOriginal: original, compression });
      else if (format === "bundle") content = await directoryArchive(doc, assets, "en");
      else if (format === "json") content = exportJSON(doc);
      else if (format === "markdown") content = exportMarkdown(doc);
      else if (format === "docx") content = exportDOCX(doc);
      else
        content = JSON.stringify({ stats: doc.stats, analysis, issues, network: false }, null, 2);
      const path = join(
        target,
        basename(file) +
          (inputs.length > 1 ? "." + (index + 1) : "") +
          "." +
          format +
          "." +
          formats.get(format),
      );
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
    }
  } catch (error) {
    console.error(JSON.stringify({ input, error: error.message }));
    process.exitCode = 1;
  }
}
