# Interaction IR v1 · Reanimation

## Try it

Open the [synthetic Markdown sample](../tests/fixtures/reanimation.md) with the local file picker, or paste the following fenced block including both fences.

~~~ce-model
range x -4 4 0.1 2
number k 1 10 1 3
f=k*x^2
check f=12
curve x f
~~~

The control fields in order are kind, identifier, minimum, maximum, step and starting value. Move x and k. Use Export → Interactive HTML to take the current state offline. Reset returns to the declared starting state. Reopening restores the exported state. Subsequent edits to an offline file are in memory only. For editing in the app, export JSON. The default archive option is script-free.

## Evidence and recovery

* Markdown preprocessing protects code and normalizes supported paired delimiters before remark. HTML adapters prefer TeX annotations. The independent math recovery pass checks adjacent plain runs and breaks for paired inline or display delimiters, cases, aligned and matrix environments. It leaves code, unrelated nodes and undelimited MathML glyphs alone. It accepts an identical equation in a delimited plain-text line for a single HTML message. It collapses an adjacent annotated and literal pair only with single-copy confirmation from plain text. Raw clipboard data remains available in the inspector. The JSON carries normalized TeX, without the raw clipboard. See math-recovered, math-plain-match, math-duplicate, math-scan-limit and math-annotation-missing.
* A ce-model fence or a contiguous group of declaration, equation and view paragraphs supplies the evidence. An adjacent HTML range or number control with a matching identifier in aria-label, explicit bounds, step and value can supply a declaration. Visible labels, units, table cells and safe SVG primitives remain in the static document. A single observed output cannot supply a missing function, constant or unit conversion. The starting point of a captured control is the observed state.
* Numbers, variables, parentheses, addition, subtraction, multiplication, division, right-associative powers, less-than and named functions are supported. Use explicit multiplication in plain input. Supported TeX forms include aligned assignments, single-letter zero subscripts, braced exponents, cdot, times, a simple indexed cube root and inclusive bounds. Arbitrary TeX, free prose, graphics and implicit units are outside the grammar. Explicit check lines compare the initial output within 1e-7 times max(1, absolute reference). A mismatch rejects the reconstruction.
* Levels are separate from document quality. I0 is static, I1 retains state without behavior, I2 replays submitted discrete observations, I3 computes a reconstruction. I4 is reserved for independently verified equivalence over a specified domain. No imported flag grants I4. Evidence and loss strings are source claims. A finite set of samples provides no guarantee at other inputs. Missing states display Unsampled. No interpolation.
* A cube-like endpoint is a geometric illustration. The test input starts with arbitrary lengths 2, 3, 4. It provides no measured crystal constants, atom positions or energy model.

## Wire format and migration

Conversation IR stays at 1. The JSON envelope stays at schema 1 for basic documents and 2 for existing rich blocks. Schema 3 uses the same message tree and adds an optional interaction on semantic blocks. Import validates, normalizes and recomputes statistics as before. Old documents require no conversion. Readers restricted to schemas 1–2 cannot open schema 3. Later [structured extensions](consonance.md) require schema 4. A ce-interaction fence accepts a bare v1 model, for example this synthetic replay.

~~~ce-interaction
{"version":1,"evidence":"Synthetic example","loss":"Only endpoints observed","controls":[{"id":"p","kind":"range","min":0,"max":2,"step":1,"initial":0,"value":0}],"outputs":[],"samples":[{"at":0,"text":"Low"},{"at":2,"text":"High"}]}
~~~

Each control has a unique ASCII identifier starting with a letter. Numeric controls use range or number. Checkbox and switch take 0 or 1. Radio and tabs bind an integer index to labels. Multi binds a bit mask to labels. The latter three use kind radio, tabs and multi. Up to 12 labels per control. Outputs are ordered objects with id and expr. For example {"id":"area","expr":["*","x","y"]}. Expressions are finite numbers, identifiers or arrays with a fixed operator followed by operands. Additional operators are min, max, eq, sin, cos, abs, sqrt, log, exp and lazy if. Dependencies may point forward. The validator rejects cycles, unresolved names, extra fields, unsupported operators and versions. Samples are distinct {at,text} observations for one control without computed outputs. The optional view has kind and keys. Use curve with an input and output, rect with two dimensions, cell with three dimensions, bars or stacked with up to 16 values. Geometry uses generated numeric polyline coordinates only. In v0.6.0 curves used 81 equally spaced inputs, including values between slider steps. Since [Empiria](empiria.md) the reader starts with 24 intervals and subdivides up to three levels. Curves may miss discontinuities. Chart filtering in the app changes the visible chart rows only. The complete explicit source table remains available.

## Runtime and limits

The design borrows data-only expression trees from [JsonLogic](https://jsonlogic.com/) and named parameters from [Vega-Lite](https://vega.github.io/vega-lite/docs/parameter.html). Neither interpreter is shipped. Each widget compiles once to a fixed operator table and topologically ordered reads from a Map. Input changes recompute just that widget. There is no property traversal, arbitrary code, fetch, storage or file API in the runner. Each model allows 12 controls, 24 outputs, 512 expression nodes, depth 18 and 64 observations. Numeric magnitudes above 1e100 or non-finite results fail. Up to 32 models per document. A failed evaluation clears the graph and reports an error. Diagnostics include interaction-state, interaction-recovered, interaction-incomplete, interaction-rejected and interaction-limit.

Both HTML paths render the static tree and run assertSafeExportTree. The interactive path attaches model data with DOM attributes after validation. The only script contains the project's import-free TypeScript runtime compiled at build time, loaded on demand for export. A fresh nonce permits this script. Network connections and objects are denied. No input is interpolated into script source. File integrity still depends on trusted delivery. Check the sample against `SHA256SUMS.txt` before opening it.

## Optional local sampler preview

The [capture directory](../capture) is a Chromium MV3 developer preview. Load unpacked only if you want to test this mode. Permissions are `activeTab`, `scripting` and `storage`. No host permissions or content scripts. On an authorized page, keep one supported control visible outside forms, manually adjust it, select a single visible output text node and choose Sample in the popup. Repeat for a second state. Copy the generated fence to the app. The current sampler keeps one preview in `chrome.storage.session` so you can import it on the app tab. Clear it after use. Do not select private credentials. The sampler never operates source controls. It supports simple range, switch, checkbox or text-only tab list states, rejects changed document identity and conflicting outputs, and cannot establish that a dynamically replaced control with the same bounds has the same meaning. Review the output before use. No cross-frame, hidden data, account access, private APIs, original JavaScript or automatic sampling. Tests cover the isolated read function and replay on synthetic browser DOM. No packaged extension or platform compatibility claim.

## Interaction IR in 0.8.0

The declaration alias x=r mm binds x to an explicitly declared control r with a matching unit. Use pi or π in expressions. Duplicate declarations, cycles and mismatched observations fail validation. See [the evidence limits](universality.md).
