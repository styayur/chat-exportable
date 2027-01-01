# Screenshots

## Interoperability

The [v0.15.0 and v0.20.0 comparison](../interoperability.md) uses the same [synthetic legend and media fixture](../../tests/fixtures/relations.html). The six values illustrate a reported layout issue. They are separate from the browser timing measurements.

## Universality

Headless Chromium 161.0.8219.4 on Windows x64, local 0.8.0 production build. The content is the synthetic [Empiria Markdown fixture](../../tests/fixtures/empiria.md). For that version, check out v0.8.0, build the site, set `CE_SCREENSHOTS` to an output directory and run `npm run bench:editor`. Mobile mode uses touch emulation in a desktop browser. All viewports are 888 CSS pixels high.

| Width | Reader | Editor | Table of contents | Dark mode |
| --- | --- | --- | --- | --- |
| 1,380 | [Read](universality/desktop-read.png) | [Edit](universality/desktop-edit.png) | Pinned in reader | [Dark](universality/desktop-dark.png) |
| 390 | [Read](universality/mobile-read.png) | [Edit](universality/mobile-edit.png) | [Drawer](universality/mobile-drawer.png) | [Dark](universality/mobile-dark.png) |
| 320 | [Read](universality/compact-read.png) | [Edit](universality/compact-edit.png) | [Drawer](universality/compact-drawer.png) | [Dark](universality/compact-dark.png) |

## Earlier screenshots

Captured from the production build (`vite preview` at `/chat-exportable/`) with Playwright Chromium in headless mode. The pasted content is the **synthetic** fixture `tests/fixtures/chatgpt-mixed.html` — it resembles ChatGPT clipboard DOM structure but is not a real captured ChatGPT session.

- Captured at: see [capture metadata](capture-meta.json)
- Environment: Playwright Chromium (headless), win32 x64, Node v26.14.0, AMD Ryzen 7 H 255 w/ Radeon 780M Graphics
- Reproduction: `npm run build` then `npm run screenshots` (metadata is written to `capture-meta.json`)
- Viewport: desktop 1440×900, mobile 390×844 at 2× DPR, dark mode via `prefers-color-scheme: dark`

| File | What it shows |
| --- | --- |
| `desktop-empty.png` | Brand, paste shortcut and information button. |
| `mobile-empty.png` | Touch paste action. |
| `desktop-reading.png` | Reading state after synthetic multi-turn paste: source badge, 阅读/原文 switch, role headers with copy/collapse controls, KaTeX display math, table. |
| `desktop-diagnostics.png` | Diagnostics tab in the `i` dialog: source/adapter/timings, structural stats and explicit degradation records (`link-blocked`, `attachment-link-unavailable`, `image-blocked`, `svg-ignored`, `unsafe-html-removed`, `math-annotation-missing`, `chatgpt-structure`, `code-language`). |
| `mobile-reading.png` | Mobile viewport reading state: single-column sheet, wrapped toolbar, readable typography and math. |
| `dark-reading.png` | Dark colour scheme using `prefers-color-scheme` tokens and dual-theme Shiki output. |
| `export-offline.png` | Exported self-contained offline HTML opened from disk: embedded typography, math and tables with no interactive chrome. |

Visual notes: Terics-inspired quiet paper surface (`#f8faf6`), deep green accent (`#315b50`), generous whitespace, restrained borders/shadows, sans UI chrome and readable document typography. Light-mode Shiki uses `github-light-high-contrast`. Assess contrast against the actual foreground and background colors for the version you ship.
