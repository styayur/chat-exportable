# chat-exportable SDK & CLI · 0.20.x

Use Node.js 22.12 or later. Choose one setup for the [standalone MIT package](../LICENSING.md).

- **Release download.** Extract the SDK archive (for example, `chat-exportable-0.20.3-sdk-cli.tar.gz` for version 0.20.3) from [Releases](https://github.com/styayur/chat-exportable/releases). In the directory containing `cli.mjs`, run `npm install --omit=dev --ignore-scripts`.
- **From source.** At the repository root run `npm ci`, then `npm run build:sdk`. Change to `sdk-dist/`.

Conversion runs locally after installation. Start with `node example.mjs`. Replace the input filenames below with local files. See `types/sdk.d.ts` for the API.

```powershell
node example.mjs
node cli.mjs --format report --out reports input.md page.html saved.json
node cli.mjs --format archive --out exports input.md
node cli.mjs --format interactive --out exports input.md
node cli.mjs --format json --out exports input.md
node cli.mjs --format markdown --out exports saved.json
```

Each output is created exclusively. A collision or invalid file sets a failing exit code and the batch continues. Use a fresh directory. Reports include document data. Keep them private. URL checks are structural and never test remote availability. Use trusted local paths, including all directory ancestors.

The ESM browser entry `index.js` uses the ambient browser DOM. The Node entry `node.mjs` installs a process-wide inert jsdom if no document is present. Use a separate process for headless batches. No scripts or subresources from input are enabled. Use the browser for full diagram rendering. Headless diagram fallback preserves code and reports loss.

`parse(string | {html,text})` detects, normalizes and recovers a document. `recover({html,text})` explicitly enables layout recovery. `originalEvidence(doc)` accesses local source nodes. `analyze(doc)` returns references, metrics, sections and edges. `nodeEntries(doc)` joins document-scoped IDs and evidence to IR nodes. `applyTransaction(doc, step)` returns a revision with before and after documents. `createHistory(doc)` manages undo, redo and reset. `serialize(doc)` returns the transport object. `exportJSON(doc)` and `exportMarkdown(doc)` return strings. `validate(json)` returns a normalized document or throws. `await exportHTML(doc, {interactive:true})` returns HTML plus diagnostics. `evaluateInteraction(model, values)` evaluates only validated expressions. `parseQuantity`, `formulas` and `evaluateInteraction` require no DOM.

## Interoperability 0.20

The CLI supports archive, interactive, markdown, json, docx, cea, bundle, report, graph, validate, migrate and experimental epub. Pass several local files for a batch. Validation accepts native conversation JSON and CEA. Migration accepts complete CEA files only and keeps the original payload, including any private source. Use a runtime supporting deflate-raw for compression. See [CEA migration](cea.md).

```sh
node cli.mjs --format validate --out checked old.cea saved.json
node cli.mjs --format graph --out relations old.cea
node cli.mjs --format migrate --deflate --out compressed old.cea
node cli.mjs --format epub --out books saved.json
```

For examples that import `"chat-exportable"`, run `npm pack` in the SDK directory and install the resulting local tarball in your project. Save the example as an `.mjs` file in that project.

```js
import { readFile, writeFile } from "node:fs/promises"
import { importCEA, migrateCEA, componentGraph } from "chat-exportable"
const original = await readFile("old.cea")
const { result, extensions } = await importCEA(original)
console.log(componentGraph(result.conversation), Object.keys(extensions ?? {}))
await writeFile("copy.cea", await migrateCEA(original, "deflate"), { flag: "wx" })
```

The package ships declarations and schemas. The browser UI is optional. For a Node batch, install dependencies before disconnecting. Do not render previews from unknown archives. PDF uses browser printing.

## Literature experiment

Import `./literature.mjs` by file path in a separate workflow. `metadataRequest(provider, doi)` returns a URL for Crossref or DataCite. Opening that URL discloses the DOI and normal network metadata to that service. This package never opens it. `compareMetadata(source, object, provider)` accepts CSL JSON, Crossref or DataCite response objects and rejects a mismatched DOI. Review candidates separately. `bibliography(records, "ris" | "bibtex")` emits generic entries using only supplied fields. Review formatting and special characters before use. There is no citation-style renderer or automatic enrichment.

## Consonance 0.9

The public API adds Layout, Component, Question, ComponentEvent, connections, validateLayout, validateModel and transition. Model is now the union of NumericModel (version 1) and Component (version 2). Narrow by version before editing a declaration. Existing numerical inputs remain valid. See the [format](consonance.md). The SDK archive includes conversation-v4.schema.json and reader.mjs. After extracting, run npm pack and install the generated .tgz in an empty Node project. Node uses jsdom for parsing and static rendering. Use a browser for visual acceptance, interactive controls and print.

~~~js
import {readFile, writeFile} from "node:fs/promises"
import {validate, connections, nodeEntries, transition, exportHTML, exportJSON} from "chat-exportable"
const doc = validate(await readFile("chat-exportable-0.9.0-layout.json", "utf8"))
console.log(connections(doc))
for (const {kind,node} of nodeEntries(doc)) {
  if (kind !== "interaction" || node.interaction?.version !== 2) continue
  const model = node.interaction
  transition(model, {type:"choose", id:model.controls[0].id, value:1})
}
await writeFile("saved.json", exportJSON(doc), {flag:"wx"})
await writeFile("exercise.html", (await exportHTML(doc,{interactive:true})).html, {flag:"wx"})
~~~

From the project with the local package installed, batch convert with `node node_modules/chat-exportable/cli.mjs --format archive --out archives one.json two.html`. For an independent text reading use `node node_modules/chat-exportable/reader.mjs saved.json`. The example operates on the synthetic release sample.

See [Reconstruction IR](reconstruction.md) for reconstruct, scoped truth, candidate inspection and parse options.

## Adaptation

Use parse(input, {reconstruction: {threshold: 0.9, limit: 6, timeoutMs: 100, signal}}) or set reconstruction to false. The threshold floor is 0.75. Pass an onStep callback to observe proposal and validation stages. The callback is local code provided by the application. Never derive it from input. recoveryLog(doc) returns an independent copy of the in-memory routing records. progressive(text, options) is an async iterator over a first attempt and an expanded search, with a cancellation point between them. See [behavior and evidence](adaptation.md).

## v0.10.0 · Compatibility / 兼容性

The named exports from 0.9.1, alpha.1, alpha.2 and beta.1 remain available. For typed code see the bundled declarations. Use Node with the Node entry or provide a browser DOM. To reproduce the historical migration checks, place the extracted `sdk/`, `dist/` and release layout JSON in `DIR`. From the repository root run `node scripts/migrate-sdk.mjs DIR` and `node scripts/upgrade.mjs DIR/dist VERSION` for the corresponding release, including rc.1.

- parse(raw) leaves missing numeric functions unresolved. parse(raw, {productTrial:true}) explicitly requests the legacy I1 product experiment. Do not supply this option from untrusted data. Old models remain importable, including marked hypotheses. A previously saved hypothesis is a historical claim.
- capturedInput(doc) returns a frozen pair or null for a restored browser record. await captureSHA256(doc) hashes UTF-8 JSON.stringify([html,text]) with Web Crypto. It returns null for missing captures and rejects if SubtleCrypto is unavailable. Compare only like captures. originalEvidence(doc) returns a defensive copy. Keep the original separately when storing JSON.
- Read recoveryLog(doc) after parsing. A rolled-back entry has unresolved layout and zero confidence. Aborting an observer or exceeding the time budget discards the whole adaptive batch. Existing non-adaptive adapters still apply. Working revisions can change source.raw. Use capturedInput for the preserved source. No wire schema change.

默认不按单个快照推算函数。旧试算须显式传 productTrial，原有 I1 记录可读。捕获摘要只覆盖收到的两个字符串，工作副本与原件分开。历史会话缺少原件时返回 null。调度日志只供当前解析使用，跨版本迁移请保留原文件并使用 JSON。详见 [迁移说明](convergence.md)。

## 0.10.1 · Reading evidence and Word

Existing entry points and snapshot() stay available. The Node and browser SDK add exportDOCX(doc, {locale:"en"}) returning a Uint8Array. The CLI accepts --format docx, keeps exclusive file creation and reports missingSourceLinks per group occurrence. No external images or fonts are embedded in DOCX.

Use readingEvidence(doc) or analyze(doc).citations for position, name, rule, urls, total, missingCount and status (linked, partial, label or unresolved). The historical references array is still per link or label. It can include ordinary links and is not the denominator for grouped citations. The structures array records the message role, position, grouping rule, block kind, level and optional reason. Aggregates include exact, reconstructed, partial and unknown. Evidence is recomputed from validated nodes. A message with explicit inline citations uses an optional citation flag on emphasis. Earlier readers retain the children without the flag. The JSON envelope remains compatible.

    const doc = parse("Atlas Press+2")
    const evidence = readingEvidence(doc)
    const bytes = exportDOCX(doc)

引用组缺失数按出现位置计。复制诊断时注意名称和地址可能涉及隐私。SDK 的 snapshot 仍返回技术状态，阅读格式单独取可见值。详见 [阅读与导出](fidelity.md)。

## Workstation 0.15

Build the SDK as described above. Run the following shell commands from the repository root. The Node entry supplies an inert DOM. The browser entry uses the caller’s DOM. File contents stay local.

```js
import { acquire, exportCEA, importCEA, componentGraph } from "chat-exportable";
const {conversation} = acquire({html:"", text:"User: Hello"});
const bytes = await exportCEA(conversation, {includeOriginal:true});
const restored = await importCEA(bytes);
console.log(componentGraph(restored.result.conversation));
```

```sh
node sdk-dist/cli.mjs --format cea --include-original --out portable example.md
node sdk-dist/cli.mjs --format report --out checks portable/example.md.cea.cea
node sdk-dist/cli.mjs --format bundle --range 1-3 --out notes conversations.json
node sdk-dist/cli.mjs --format markdown --redact --out share example.md
```

Use splitExport for arrays, sourceAdapters for structural protocols, selectDocument for ranges and fidelity for loss warnings. CLI refuses overwrite. The CLI rejects `--include-original` with `--range` or `--redact`. Inspect masked text manually before sharing.
