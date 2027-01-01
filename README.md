# chat-exportable

[中文说明](./README.zh-CN.md) · [Live demo](https://styayur.github.io/chat-exportable/) · [Releases](https://github.com/styayur/chat-exportable/releases)

Copy an AI answer or a conversation. Paste it into the reader with **Ctrl+V** or **⌘V**. Check the headings and formulas, then export HTML for offline reading, Word for editing, Markdown or JSON for reuse, or print to PDF.

Parsing and export run in your browser without an account, extension or AI API. Saved conversations can persist in this browser after you close the tab. Loading a remote image contacts its host. Back up the library before upgrading.

Open **Info** to import files or restore a draft. Use **More → Organize** to edit roles and split a conversation. Under **Export → Range & files**, choose sections and local media. For a portable archive, use [CEA](docs/cea.md). For batch work, see the [SDK and CLI](docs/sdk.md).

[Try a synthetic workbook](tests/fixtures/empiria.md) · [Release notes](docs/releases/v0.20.3.md) · [Migration and limits](docs/interoperability.md) · [Roadmap](ROADMAP.md)

## Highlights

- **Paste-first reading view**: paste on the start screen or open the **i** panel to import a file.
- **Faithful structure**: headings, nested lists, task lists, GitHub Flavored Markdown tables and HTML cells spanning rows or columns, blockquotes, fenced code with language and indentation, inline and display math, images, links, and attachments.
- **ChatGPT clipboard HTML adapter** plus Markdown, plain-text dialogue, generic HTML, and conversation JSON import.
- **KaTeX math** extracted from KaTeX/MathML annotations. When the LaTeX source is missing, only the visible text is kept and a diagnostic is recorded — sources are never invented.
- **Syntax highlighting** with Shiki via lazy per-language loading; unknown or very large blocks gracefully stay plain text.
- **Mermaid diagrams** rendered and sanitized; failures keep the Mermaid source.
- **Dialogue tools**: role labels, table of contents, full-text search with hit navigation, per-message collapse and copy, raw clipboard view, diagnostics view, IR inspection.
- **Local history** uses IndexedDB with version history and recoverable deletion. To retain available originals, opt in under **Export → Range & files** and choose **Apply** before saving. Open **Raw** to check what a revision contains.
- **Exports**:
  - Self-contained offline `.html` (inline CSS, KaTeX CSS + fonts, highlighted code, sanitized Mermaid SVG; zero scripts; strict CSP; no automatic network requests).
  - Interactive HTML for supported models runs only the built-in offline reader.
  - Markdown for text editing, [JSON schemas 1–4](docs/formats.md) for re-import, or [CEA](docs/cea.md) for a snapshot with optional attachments and originals.
  - Word, experimental EPUB 3 and a ZIP bundle of HTML, Markdown and assets.
  - Browser print / Save as PDF with print-optimized pagination, overflow handling and colors.
- **PWA**: the shell is available first. Mermaid and uncommon languages cache on demand.
- **Bilingual UI** (中文 / English), system dark mode, keyboard and screen-reader affordances, mobile-friendly layout.

## Quick start

Install Node.js 22.12 or later. From the repository root, run `npm ci`, then `npm run dev`. Open the URL shown in the terminal (normally `http://127.0.0.1:5173/chat-exportable/`). Stop the server with **Ctrl+C**.

To preview the production build, run `npm run build`, then `npm run preview`. Stop the preview before testing so Playwright can use port 4173.

```bash
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

On Windows the suite also uses Microsoft Edge. See [browser setup](CONTRIBUTING.md).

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

1. Copy content from ChatGPT (or another AI chat / Markdown source). Depending on the source, a selection may include both HTML and plain text.
2. Open the site and press **Ctrl / ⌘ + V** anywhere outside a text field. If the browser blocks clipboard access, open **i → Guide → Paste manually**, paste into the text field and choose **Load**.
3. Read the rendered document. Use the top-right controls for table of contents, search (`Ctrl / ⌘ + F`), export, more actions (`···`) and the `i` info dialog (guide, diagnostics, about, language, local data).
4. External images are **not** loaded automatically. Choose **Load image** on a placeholder or confirm **More → Load all remote images**. Either action contacts the image hosts.
5. Open **Export** to choose a format. For PDF, select **Save as PDF** in the print dialog.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl / ⌘ + V` | Paste and parse clipboard content |
| `Ctrl / ⌘ + F` | Open in-document search (`Enter` / `Shift+Enter` to navigate, `Esc` to close) |
| `Esc` | Close menus, dialogs or search |
| `↑` / `↓` / `Home` / `End` | Navigate menus and tabs when focused |
| `Tab` / `Shift+Tab` | Move focus; a skip link jumps to the main content |

## Release history

See the [changelog](CHANGELOG.md) and [versioned release notes](docs/releases) for earlier releases and migration guidance.

## Security and privacy

All pasted content is treated as untrusted input. The pipeline strips scripts, frames, objects, forms, dangerous attributes and `javascript:`/`data:`/`vbscript:` URLs; rebuilds supported SVG primitives through a closed vocabulary and sanitizes Mermaid output; neutralizes DOM clobbering names/ids; never evaluates pasted JavaScript; blocks remote resource loading by default; enforces input and rendering size limits; and refuses to export unsafe trees. The archive HTML export contains no scripts and a `default-src 'none'` CSP.

See [SECURITY.md](./SECURITY.md) and [docs/security-privacy.md](./docs/security-privacy.md) for the full threat model and privacy statement.

## Known limitations

- **Test fixtures are synthetic.** This repository does not contain captured real ChatGPT clipboard samples; `tests/fixtures/manifest.json` marks every fixture `provenance: "synthetic"`, `capturedAt: null`. They were authored from publicly visible ChatGPT export/copy DOM characteristics. Real clipboard samples may vary with ChatGPT UI changes.
- Missing LaTeX source, attachment contents, or remote resources are preserved as explicit fallbacks or names — never fabricated.
- ChatGPT sandbox/file links (`sandbox:`, `file:`) cannot be resolved outside the original platform; only the attachment name is kept.
- Archive HTML uses placeholders for remote images. Markdown can retain their URLs, so other viewers may load them automatically. Markdown also loses some layout and interactive state.
- Mermaid rendering depends on the bundled Mermaid version; unsupported diagram syntax keeps its source and reports a diagnostic.
- Syntax highlighting covers a curated set of languages; other languages render as plain text with language label.
- Print-to-PDF layout depends on the browser's print dialog; there is no server-side PDF generator.

## Development and testing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [docs/testing.md](./docs/testing.md). Architecture, data format and design notes live in [docs/architecture.md](./docs/architecture.md), [docs/formats.md](./docs/formats.md) and [docs/design.md](./docs/design.md). Measured performance numbers are in [docs/benchmarks.md](./docs/benchmarks.md); real UI captures and design notes are in [docs/screenshots/README.md](./docs/screenshots/README.md).

## License

[AGPL-3.0-only](./LICENSE) · [SDK / CEA — MIT](./LICENSING.md)
