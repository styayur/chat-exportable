# Veracity · Recovery and measurement

The measurements and recovery rules below describe v0.5.0. For later interactive and layout extensions, see [JSON schemas 1–4](formats.md) and the [optional sampler](../capture/README.md).

## Evidence model

Adapters produce familiar blocks. Source-specific evidence such as explicit chart tables, controls and SVG is read before HTML loses its structure. The recovery pass groups adjacent blocks before normalization. Existing math, list, code, Mermaid and table nodes stay in the same IR. Each semantic wrapper contains the retained blocks, source hint (line, block span or HTML evidence), a versioned rule and a level. Hints refer to the relevant input representation. They are not byte offsets. Use About to disable layout grouping and reparse the original input. JSON import preserves recorded decisions. Treat provenance on imported JSON as an assertion by the file's author.

| Level | Evidence | Boundary |
| --- | --- | --- |
| Exact | Directly provided structure such as disclosure content | Only the represented fields are asserted |
| Reconstructed | Repeated label and score pairs, explicit arrows, version or layer labels, linked references, or a complete labeled table with chart intent | Typography, authorship and original pixels cannot be inferred |
| Partial | Unbound legends, axis labels, remote links, missing interactive state, incomplete diagram | Keep known values in order, record missing information and show the limitation |

A chart needs an HTML table with `data-chart="bar"` or `data-chart="stacked"`, header cells, distinct series names, category labels and a rectangular matrix of nonnegative decimals. At most 100 categories and eight series are drawn. Unsupported data remains tabular. There is no axis interpolation. A flattened chart description stays prose. DOI links and source names are preserved as supplied. Favicon suppression is scoped to recognizable standalone service icons. Remote image content requires an explicit load. A repository viewer URL is never converted into a guessed raw URL.

A future DOM collector can submit a RawClipboardInput with inert HTML and a plain-text fallback. Supply real table headers, control attributes, accessibility labels or explicit Mermaid source if available. Current values absent from the serialization, event handlers, model logic and live state cannot be recovered. Geometry is projected into an allowlist of shapes and attributes with limits of 512 nodes, depth 16 and 100,000 serialized characters. Unsupported SVG falls back to available labels. No pasted script runs.

Offline HTML retains static layouts, chart tables, safe geometry and local math. Markdown serializes children and loss notes, flattens layouts and points readers to HTML or JSON for geometry. The JSON envelope uses schema 2 when semantic nodes are present. Plain documents can still use schema 1. PDF uses browser print. Browser pagination and available local fonts can vary.

## CFB v1

Run `npm run cfb` from the repository root. The [manifest](../tests/cfb/manifest.json) pins the [19 original synthetic cases](../tests/cfb/expected.json) and two optional local inputs by digest. Expected fields were specified by hand. The public gate fails on any mismatch. Security coverage also runs in [Vitest](../tests/integration/recovery-safety.test.ts) and Playwright. Private Markdown and external dataset rows stay outside Git, CI and release assets. There are zero authorized live ChatGPT clipboard or DOM captures in this release.

For optional diagnostics set CFB_SPEC to the raw [CommonMark 0.31.2 examples](https://spec.commonmark.org/0.31.2/spec.json) file, and CFB_WILD to the exact local JSON projection of [WildChat-1M (Allen AI)](https://huggingface.co/datasets/allenai/WildChat-1M). The projection is an array of arrays of role/content objects. It excludes flagged toxic or redacted conversations and restricts length and turn count. Identical rows are deduplicated. The runner escapes the text into synthetic role containers. This measures retention given explicit roles. It cannot measure role inference on unseen platform markup. External diagnostics do not determine the synthetic gate. See [the recorded results](cfb-v1.json) for failure IDs.

| Test | v0.4.0 | v0.5.0 |
| --- | ---: | ---: |
| Message present at expected index, 496 unique conversations | 2465/2476 | 2476/2476 |
| Exact role at index | 2440/2476 | 2476/2476 |
| Equal compact message text | 2436/2476 | 2472/2476 |
| Exact ordered semantic kinds per case | 6/19 | 19/19 |
| Correct predicted kind at reference position | no predictions | 13/13 |
| Exact TeX with successful typesetting | 2/4 | 4/4 |
| Equal reference table matrix | 3/3 | 3/3 |
| Correct series, category and value in a recognized chart | 0/6 | 6/6 |
| Missing expected loss code | 3/3 | 0/3 |
| Equal message trees after JSON round trip | 17/19 | 19/19 |
| Compact IR text equal to CommonMark reference textContent | 337/652 | 337/652 |

Whitespace and selected zero-width characters are ignored in compact text. Four dataset messages contain problematic control characters (109.3, 176.2, 176.4, 456.8). The CommonMark mismatch set is unchanged. Block markers, raw HTML, code, automatic format detection and safe link handling can produce different visible text. This probe has no HTML conformance score. The small chart, math and loss denominators limit generalization.

## Design and research references

- [Terics](https://github.com/styayur/terics) provided a reference for restrained controls, typography, surface hierarchy and progressive disclosure.
- [GFM](https://github.github.com/gfm/), [remark-gfm](https://github.com/remarkjs/remark-gfm), [remark-math](https://github.com/remarkjs/remark-math) and [KaTeX support](https://katex.org/docs/supported.html) guided syntax and fallback checks. Runtime versions are pinned in package-lock.json.
- [Mermaid](https://github.com/mermaid-js/mermaid) and [ECharts examples](https://github.com/apache/echarts-examples) informed the distinction between diagram source and explicitly mapped data. The bar renderer uses local DOM and CSS.
- [LMSYS Arena](https://huggingface.co/datasets/lmsys/chatbot_arena_conversations) was reviewed for scope. No gated data was imported.
- [chatgpt-to-markdown](https://github.com/sanand0/chatgpt-to-markdown), [chatgpt-exporter](https://github.com/pionxzh/chatgpt-exporter) and [ai-chat-exporter](https://github.com/nuncaeslupus/ai-chat-exporter) were examined as references for capture and export boundaries. No code or fixtures were copied from these projects.
