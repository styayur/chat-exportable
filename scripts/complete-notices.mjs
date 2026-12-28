import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const folder = process.argv[2];
if (!["dist", "sdk-dist"].includes(folder)) throw Error("Unknown output directory");
const path = join(folder, "THIRD-PARTY.md");
const original = await readFile(path, "utf8");
const upstream = "https://github.com/remarkjs/remark-math/blob/d5d0660b150810a535bbb07eac6cc96a4510aa24/license";
const licence = await readFile("LICENSES/remark-math-6.0.0.txt", "utf8");
// The published package references the monorepo licence without including a copy.
const complete = original.replace(
  /^(## remark-math - 6\.0\.0 \(MIT\))\n\s*(?=^## |(?![\s\S]))/m,
  (_, title) => `${title}\n\n[Source](${upstream})\n\n${licence.trim()}\n\n`,
);
const empty = complete.match(/^## [^\n]+ - [^\n]+\n\s*(?=^## |(?![\s\S]))/m);
if (!complete.includes("Junyoung Choi") || empty) {
  throw Error(`Incomplete package notice in ${path}: ${empty?.[0] ?? "remark-math"}`);
}
await writeFile(path, complete);
