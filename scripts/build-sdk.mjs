import { build } from "vite";
import { readFile, writeFile, copyFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const out = "sdk-dist";
await build({
  configFile: false,
  base: "./",
  publicDir: false,
  build: {
    license: { fileName: "THIRD-PARTY.md" },
    target: "es2022",
    outDir: out,
    emptyOutDir: true,
    lib: { entry: "src/sdk.ts", formats: ["es"], fileName: () => "index.js" },
  },
});
const require = createRequire(import.meta.url);
execFileSync(process.execPath, ["scripts/complete-notices.mjs", out], { stdio: "inherit" });
const tsc = path.join(path.dirname(require.resolve("typescript/package.json")), "bin", "tsc");
execFileSync(process.execPath, [tsc, "-p", "tsconfig.sdk.json"], { stdio: "inherit" });
// NodeNext requires explicit suffixes, including on import() types.
for (const f of await readdir(out + "/types", { recursive: true })) {
  if (!f.endsWith(".d.ts")) continue;
  const file = path.join(out, "types", f);
  await writeFile(
    file,
    (await readFile(file, "utf8")).replace(/(["'])(\.\.?\/[^"']+)\1/g, (match, q, p) =>
      p.endsWith(".js") ? match : q + p + ".js" + q,
    ),
  );
}
await writeFile(
  out + "/package.json",
  JSON.stringify(
    {
      name: "chat-exportable",
      version: pkg.version,
      license: "MIT",
      type: "module",
      bin: { "chat-exportable": "./cli.mjs" },
      engines: pkg.engines,
      exports: {
        ".": { types: "./types/sdk.d.ts", node: "./node.mjs", default: "./index.js" },
        "./browser": "./index.js",
      },
      dependencies: { jsdom: require("jsdom/package.json").version },
    },
    null,
    2,
  ),
);
for (const file of ["literature.mjs", "dom.mjs", "node.mjs", "cli.mjs", "example.mjs"])
  await copyFile("sdk/" + file, out + "/" + file);
await copyFile("docs/conversation-v4.schema.json",out+"/conversation-v4.schema.json");
await copyFile("sdk/reader.mjs",out+"/reader.mjs");
await copyFile("docs/cea-v1.schema.json",out+"/cea-v1.schema.json");
await copyFile("docs/cea.md",out+"/cea.md");
await copyFile("LICENSES/MIT.txt", out + "/LICENSE");
await copyFile("docs/sdk.md", out + "/README.md");
