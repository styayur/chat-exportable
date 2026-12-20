# Screenshots

Captured from the production build (`vite preview` at `/chat-exportable/`) with Playwright Chromium in headless mode. The pasted content is the **synthetic** fixture `tests/fixtures/chatgpt-mixed.html` — it resembles ChatGPT clipboard DOM structure but is not a real captured ChatGPT session.

- Captured at: 2026-12-20T19:02:29.723Z
- Environment: Playwright Chromium (headless), win32 x64, Node v26.14.0, AMD Ryzen 7 H 255 w/ Radeon 780M Graphics
- Reproduction: `npm run build` then `npm run screenshots` (metadata is written to `capture-meta.json`)
- Viewport: desktop 1440×900, mobile 390×844 at 2× DPR, dark mode via `prefers-color-scheme: dark`

| File | What it shows |
| --- | --- |
| `desktop-empty.png` | Initial empty state: brand, paste lead, paste entry, privacy note and manual-paste fallback; no marketing sections or cards. |
| `desktop-reading.png` | Reading state after synthetic multi-turn paste: source badge/timing, 阅读/原文 switch, role headers with copy/collapse controls, KaTeX display math, table. |
| `desktop-diagnostics.png` | Diagnostics tab in the `i` dialog: source/adapter/timings, structural stats and explicit degradation records (`link-blocked`, `attachment-link-unavailable`, `image-blocked`, `svg-ignored`, `unsafe-html-removed`, `math-annotation-missing`, `chatgpt-structure`, `code-language`). |
| `mobile-reading.png` | Mobile viewport reading state: single-column sheet, wrapped toolbar, readable typography and math. |
| `dark-reading.png` | Dark colour scheme using `prefers-color-scheme` tokens and dual-theme Shiki output. |
| `export-offline.png` | Exported self-contained offline HTML opened from disk: embedded typography, math and tables with no interactive chrome. |

Visual notes: Terics-inspired quiet paper surface (`#f8faf6`), deep green accent (`#315b50`), generous whitespace, restrained borders/shadows, sans UI chrome and readable document typography. Light-mode Shiki uses `github-light-high-contrast` so code tokens meet WCAG AA contrast on the paper surface.
