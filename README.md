# chat-exportable

[ZeroVer · 0.x.y · ROADMAP](ROADMAP.md) · [CEA and migration](docs/cea.md)

## v0.20.0 — Interoperability Stable

[Release notes](docs/releases/v0.20.0.md) · [Technical decisions](docs/interoperability.md)

Paste to read immediately. Open Info to import files, restore a draft or back up the library. Use More → Organize to edit roles and split a conversation. Export → Range & files lets you choose sections and local media. Use [CEA](docs/cea.md) for portable archives. The [SDK and CLI](docs/sdk.md) also work offline. ZeroVer keeps published versions on 0.x.y. Review [migration, evidence and limits](docs/interoperability.md).

## v0.10.1 — Fidelity Stable

[Release notes](docs/releases/v0.10.1.md) · [Reading and export](docs/fidelity.md) · [RFB v1](docs/rfb-v1.md)

Keep grouped content and source labels together. Open Info → Diagnostics for missing links, recovery evidence and export scope. Save a Word document from Export or use the SDK and command line. Keep JSON for editing.

## v0.10.0 — Convergence

[Release notes](docs/releases/v0.10.0.md) · [Help and migration](docs/convergence.md) · [Frozen synthetic tests](docs/cfb-v7.md)

Check the local SHA-256 digest in Raw. Use Info → Diagnostics to inspect source paragraphs, compare layout changes and undo a recovery. The mobile workspace fills the available width. Automatic recovery leaves missing functions and connections unresolved. Optional product trials are marked I1. Keep original files separately.

[中文说明](./README.zh-CN.md) · [Live demo](https://styayur.github.io/chat-exportable/) · [Releases](https://github.com/styayur/chat-exportable/releases)

A local-first web renderer and exporter for AI conversations. Copy an AI answer or a whole thread, open the page, press **Ctrl / ⌘ + V**, and read it as a clean document that you can export.

- No login, no browser extension, no AI API, no backend.
- Your clipboard never leaves the browser tab: parsing, rendering and export all run locally.
- No ChatGPT private endpoints are called. Pasted content is treated as untrusted input.
- Portable exports: self-contained offline HTML, standard Markdown, Word (DOCX), structured JSON, and print-to-PDF.

## v0.9.1 · Fidelity

Open authorized saved HTML to recover nested cards, metric colors, proportions and numeric controls. Repair bindings in Edit components. Single-point product hypotheses are explicitly marked. [CFB v6](docs/cfb-v6.md) · [Release notes](docs/releases/v0.9.1.md)

## v0.9.0 · Consonance

Open the [synthetic layout and quiz](tests/fixtures/consonance.html) with the file picker. Explicit arrows stay connected to their adjacent cards. Select answers, record them locally and reset. Use **Edit → Edit components** to change labels, layout or an answer key. A missing key leaves grading unavailable. Save JSON to resume editing, or choose Interactive HTML to work offline.

[Format and limits](docs/consonance.md) · [CFB v5](docs/cfb-v5.md) · [Release notes](docs/releases/v0.9.0.md)

### v0.8.0 · Universality

Long documents open in a paged working copy. Choose Edit all for the whole source. Preview and export always use the entire document. Plain headings and paragraphs can update locally. Complex syntax uses a complete reparse. Keep rich block IDs when editing and check conflicts against Raw. Use JSON to retain node identity and interaction state.

[Design, migration and limitations](docs/universality.md) · [SDK and batch conversion](docs/sdk.md) · [CFB v4](docs/cfb-v4.md) · [Release notes](docs/releases/v0.8.0.md)

### v0.7.0 · Empiria

Open the [synthetic workbook](tests/fixtures/empiria.md) as a local file. **Edit** opens a working copy. Desktop shows a side-by-side preview. On mobile, switch to Reading. **Raw** shows the captured input for this import. Use Revise on a line to edit a heading, metric or link, or insert a declared parameter. Export uses the current valid revision. Only explicit local saves persist documents.

Numeric evidence, references and a section tree are available in JSON. The inspector also shows source nodes and candidate matches. [Design and limitations](docs/empiria.md) · [Release notes](docs/releases/v0.7.0.md)

### v0.6.0 · Reanimation

Documents with headings open with a persistent sidebar on desktop. Use Contents on mobile to open the drawer. Open the [synthetic example](tests/fixtures/reanimation.md) as a local file, drag the slider and watch the volume. Export Interactive HTML to keep controls offline with the included reader. Archive HTML stays script-free. JSON v3 saves models and the app still reads earlier exports.

Recovery requires supported explicit formulas, bounds, steps and initial values. Discrete replay covers recorded states only. No original ChatGPT interactive module was available for verification. [Input guide and migration](docs/reanimation.md) · [Evaluation](docs/cfb-v2.md)

### Veracity

Scores, explicit comparisons, paper links, layers and timelines can be grouped from evidence in the source. Open **ⓘ → Diagnostics → Clipboard inspector** to review formats, raw text, recovery rules and missing information. Raw samples require confirmation before download. Guide offers manual paste and local import. About lets you turn grouping off, opt into tracking parameter removal or download all offline resources.

Charts require explicit data. Axis ticks, unbound labels and unavailable interactions have annotated static fallbacks. See the [recovery rules and test scope](docs/veracity.md).

## Highlights

- **Paste-first reading view**: the first screen only offers paste; after pasting, the page switches to a calm reading layout.
- **Faithful structure**: headings, nested lists, task lists, GFM tables (including `colspan`/`rowspan` from HTML), blockquotes, fenced code with language and indentation, inline and display math, images, links, and attachments.
- **ChatGPT clipboard HTML adapter** plus Markdown, plain-text dialogue, generic HTML, and conversation JSON import.
- **KaTeX math** extracted from KaTeX/MathML annotations. When the LaTeX source is missing, only the visible text is kept and a diagnostic is recorded — sources are never invented.
- **Syntax highlighting** with Shiki via lazy per-language loading; unknown or very large blocks gracefully stay plain text.
- **Mermaid diagrams** rendered and sanitized; failures keep the Mermaid source.
- **Dialogue tools**: role labels, table of contents, full-text search with hit navigation, per-message collapse and copy, raw clipboard view, diagnostics view, IR inspection.
- **Local history** uses IndexedDB with version history and recoverable deletion. Raw captures require explicit opt-in.
- **Exports**:
  - Self-contained offline `.html` (inline CSS, KaTeX CSS + fonts, highlighted code, sanitized Mermaid SVG; zero scripts; strict CSP; no automatic network requests).
  - Standard `.md` and `.json` (schema 1 or 2).
  - Browser print / Save as PDF with print-optimized pagination, overflow handling and colors.
- **PWA**: the shell is available first. Mermaid and uncommon languages cache on demand.
- **Bilingual UI** (中文 / English), system dark mode, keyboard and screen-reader affordances, mobile-friendly layout.

## Quick start

Requirements: Node.js ≥ 22.12 (developed and verified on Node 26; CI uses Node 22).

```bash
npm ci
npm run dev        # local dev server at http://127.0.0.1:5173/chat-exportable/
npm run build      # type-check + production build into dist/
npm run preview    # preview the production build at http://127.0.0.1:4173/chat-exportable/
npm test           # Vitest unit + integration suites (jsdom)
npm run test:e2e   # Playwright end-to-end tests against the production build
```

Other scripts:

| Script | Purpose |
| --- | --- |
| `npm run check` | TypeScript type-check only |
| `npm run bench` | Node/jsdom parse + render benchmarks (10 KB / 100 KB / 1 MB) |
| `npm run bench:browser` | Real-browser timings against the production preview |
| `npm run screenshots` | Capture desktop/mobile/dark screenshots into `docs/screenshots/` |
| `npm run verify:release` | Re-download public release assets and verify their integrity/content |
| `npm run accept:online` | Online acceptance checks against the GitHub Pages deployment |
| `npm run audit` | `npm audit --audit-level=high` |

## Usage

1. Copy content from ChatGPT (or another AI chat / Markdown source). Copying the rendered selection gives both clipboard HTML and plain text; copying a Markdown block gives plain text.
2. Open the site and press **Ctrl / ⌘ + V** anywhere outside a text field. If the browser blocks programmatic clipboard access, use **Paste from clipboard** or the manual paste dialog (`Ctrl / ⌘ + Enter` to load).
3. Read the rendered document. Use the top-right controls for table of contents, search (`Ctrl / ⌘ + F`), export, more actions (`···`) and the `i` info dialog (guide, diagnostics, about, language, local data).
4. External images are **not** loaded automatically. Click **Load image** on a placeholder if you choose to fetch it; remote requests are otherwise zero.
5. Export via **Export** (`HTML`, `Markdown`, `JSON`, `PDF via print`).

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl / ⌘ + V` | Paste and parse clipboard content |
| `Ctrl / ⌘ + F` | Open in-document search (`Enter` / `Shift+Enter` to navigate, `Esc` to close) |
| `Esc` | Close menus, dialogs or search |
| `↑` / `↓` / `Home` / `End` | Navigate menus and tabs when focused |
| `Tab` / `Shift+Tab` | Move focus; a skip link jumps to the main content |

## Version roadmap

| Version | Theme | Main additions |
| --- | --- | --- |
| `v0.1.0` | Genesis | Global paste capture, format detection, Markdown/HTML pipeline, KaTeX, syntax highlighting, Terics-inspired UI, tests, CI, Pages |
| `v0.2.0` | Fidelity | ChatGPT clipboard adapter, deterministic KaTeX/MathML extraction, tables/lists/code fidelity, Mermaid, images/attachments handling, diagnostics, raw/IR views, security hardening |
| `v0.3.0` | Dialogue | Multi-turn roles, TOC, full-text search, collapse/copy messages, local sessions, JSON import/export, adapter interface |
| `v0.4.0` | Portability | Self-contained offline HTML, Markdown/JSON/PDF exports, print styles, PWA offline, cross-browser tests, benchmarks, release verification and online acceptance |
| `v0.7.0` | Empiria | Editing, source evidence, metric groups and CFB v3 |
| `v0.9.1` | Fidelity | Visual recovery, numeric bindings and CFB v6 |
| `v0.9.0` | Consonance | Nested layouts, local quizzes, component editing and CFB v5 |
| `v0.8.0` | Universality | Stable IDs, transactions, local preview, SDK, CLI and CFB v4 |
| `v0.6.0` | Reanimation | Sidebar, formula reconstruction, offline replay and CFB v2 |
| `v0.5.0` | Veracity | Semantic recovery, math normalization, inspector, tiered offline support and CFB v1 |

See [CHANGELOG.md](./CHANGELOG.md) and [docs/releases](./docs/releases) for details.

## Security and privacy

All pasted content is treated as untrusted input. The pipeline strips scripts, frames, objects, forms, dangerous attributes and `javascript:`/`data:`/`vbscript:` URLs; rebuilds supported SVG primitives through a closed vocabulary and sanitizes Mermaid output; neutralizes DOM clobbering names/ids; never evaluates pasted JavaScript; blocks remote resource loading by default; enforces input and rendering size limits; and refuses to export unsafe trees. The archive HTML export contains no scripts and a `default-src 'none'` CSP.

See [SECURITY.md](./SECURITY.md) and [docs/security-privacy.md](./docs/security-privacy.md) for the full threat model and privacy statement.

## Known limitations

- **Test fixtures are synthetic.** This repository does not contain captured real ChatGPT clipboard samples; `tests/fixtures/manifest.json` marks every fixture `provenance: "synthetic"`, `capturedAt: null`. They were authored from publicly visible ChatGPT export/copy DOM characteristics. Real clipboard samples may vary with ChatGPT UI changes.
- Missing LaTeX source, attachment contents, or remote resources are preserved as explicit fallbacks or names — never fabricated.
- ChatGPT sandbox/file links (`sandbox:`, `file:`) cannot be resolved outside the original platform; only the attachment name is kept.
- Remote images/fonts are not embedded in exports; only raster `data:` images are embedded. Remote images appear as placeholders and are loaded only on explicit user request in the app.
- Mermaid rendering depends on the bundled Mermaid version; unsupported diagram syntax keeps its source and reports a diagnostic.
- Syntax highlighting covers a curated set of languages; other languages render as plain text with language label.
- Print-to-PDF layout depends on the browser's print dialog; there is no server-side PDF generator.

## Development and testing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [docs/testing.md](./docs/testing.md). Architecture, data format and design notes live in [docs/architecture.md](./docs/architecture.md), [docs/formats.md](./docs/formats.md) and [docs/design.md](./docs/design.md). Measured performance numbers are in [docs/benchmarks.md](./docs/benchmarks.md); real UI captures and design notes are in [docs/screenshots/README.md](./docs/screenshots/README.md).

## License

[AGPL-3.0-only](./LICENSE) · [SDK / CEA — MIT](./LICENSING.md)
