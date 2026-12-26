# chat-exportable SDK & CLI · 0.8.0

Run `npm run build:sdk` in the repository. In the extracted SDK directory install Node dependencies with `npm install --omit=dev --ignore-scripts`. Conversion runs locally after installation. Node 22.12 or newer is required. See `example.mjs` and `types/sdk.d.ts`.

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
await writeFile("saved.json", exportJSON(doc))
await writeFile("exercise.html", (await exportHTML(doc,{interactive:true})).html)
~~~

For batch conversion use npx chat-exportable --format archive --out archives one.json two.html. For an independent text reading use node node_modules/chat-exportable/reader.mjs saved.json. The example operates on the synthetic release sample.

See [Reconstruction IR](reconstruction.md) for reconstruct, scoped truth, candidate inspection and parse options.

## Adaptation

Use parse(input, {reconstruction: {threshold: 0.9, limit: 6, timeoutMs: 100, signal}}) or set reconstruction to false. The threshold floor is 0.75. Pass an onStep callback to observe proposal and validation stages. The callback is local code provided by the application. Never derive it from input. recoveryLog(doc) returns an independent copy of the in-memory routing records. progressive(text, options) is an async iterator over a first attempt and an expanded search, with a cancellation point between them. See [behavior and evidence](adaptation.md).
