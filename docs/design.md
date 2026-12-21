# Design notes

## Reference

The visual language is derived from [Terics](https://github.com/styayur/terics) (source inspiration: https://styayur.github.io/terics/): a quiet, paper-like reading surface, generous whitespace, restrained color and borders, serif/sans reading typography, and a small number of decisive controls.

## Principles applied

- **No marketing homepage.** The initial screen has a brand, a centered paste button and a circular information button. Secondary actions live in the native dialog, following the [Terics interface specification](https://github.com/styayur/terics/blob/main/.interface-design/system.md) and [stylesheet](https://github.com/styayur/terics/blob/main/src/styles.css). Secondary features live behind the `i` dialog or the `···` menu.
- **Reading-first state.** After paste, the empty state is replaced by a document sheet with a slim toolbar (source badge, metadata, 阅读/原文 tabs), a title when the document lacks headings, metadata, and the rendered article. Toolbar actions (目录, 搜索, 导出, ···) appear only in reading state.
- **Calm palette.** Paper background `#f8faf6`-like surface and deep green accent (`#315b50`), muted ink and borders from `styles/tokens.css`; dark mode follows `prefers-color-scheme` with ink-on-deep-green tokens. No gradients, no heavy shadows, no decorative cards inside the document.
- **Typography.** System serif stack for document body text, system sans stack for UI chrome, monospace stack for code, with CJK-aware line height and reading-width constraints (`.ce-doc`). Headings use a tighter scale; tables and code use horizontal scroll containers with keyboard-focusable regions.
- **Motion restraint.** Only subtle state transitions (menus, dialogs, toast); no animation on content itself; `prefers-reduced-motion` respected.
- **Bilingual by design.** All chrome strings go through `src/ui/i18n.ts`; language switch lives in the `i` dialog → 关于; `<html lang>` and document title update together. Render labels (role names, task states, collapse/expand, table/code region labels) come from `render/labels.ts` so app and exports stay consistent.
- **Dark mode.** Tokens switch via `prefers-color-scheme`; Shiki outputs dual-theme CSS variables (`defaultColor:false`) with `github-light-high-contrast`/`github-dark` (higher contrast in light mode for WCAG AA); KaTeX, Mermaid SVG, tables and code inherit theme tokens.
- **Accessibility.** Skip link, semantic landmarks (`header`, `main`, `article`, `section`, `dialog`), `aria-label`/`aria-expanded`/`aria-controls`/`aria-current` on controls, visible focus rings, keyboard-operable menus/tabs/dialogs, `role="region"` + `tabindex="0"` for scrollable tables/code, search status `aria-live`, task states with `role="img"` + text labels, sufficient contrast in both themes.
- **Mobile.** Single-column sheet, toolbar wraps, menus become touch-friendly, tables/code scroll horizontally, dialogs occupy viewport with internal scrolling, font sizes respect legibility.
- **Export document.** `document.css` styles both the reading view and offline HTML. Export mode hides interactive controls (copy/collapse, image load), shows explicit placeholders for external images, and print CSS handles page breaks, wrapping and colors. Offline exports embed the same typography so they look like the app's reading sheet.

## Screenshots

Screenshots are generated from the production build with Playwright (`npm run screenshots`) and stored in `docs/screenshots/`:

- `desktop-empty.png` — empty paste stage
- `desktop-reading.png` — rendered multi-turn conversation (math, code, table, Mermaid)
- `desktop-diagnostics.png` — diagnostics dialog
- `mobile-reading.png` — mobile viewport reading state
- `dark-reading.png` — dark mode reading state
- `export-offline.png` — opened self-contained offline HTML export

See `docs/screenshots/README.md` for capture environment details.
