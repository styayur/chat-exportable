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
