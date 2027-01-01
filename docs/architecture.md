# Architecture

[工作台与版本演进](workstation.md) · Source IR (evidence.ts) → reconstruction.ts / interaction → normalized Semantic IR → draft.ts / transaction.ts → render / export. Captured input, user revisions and derived analysis have separate lifetimes. JSON v1–4 carries normalized content, optional node identities and diagnostics. It excludes raw source. Both directions enforce the same 16,000,000 UTF-16 unit JSON limit, independently of text (2M) and HTML (4M).

## Overview

chat-exportable is a static single-page application with no server runtime. The web app runs in the browser. The standalone Node SDK supplies jsdom for headless conversion. The diagram shows the clipboard path.

```
Clipboard (HTML + plain text)
        │
        ▼
Format detection ──► Adapter ──► Recovery ──► Normalization ──► Conversation IR
(src/core/detect.ts) (src/core/adapters)               (src/core/normalize.ts) (src/core/types.ts)
                                                                              │
                         ┌────────────────────────────────────────────────────┤
                         ▼                                                    ▼
              DOM renderer (src/render)                             Serializers (src/core/serialize)
              renderConversationInto()                              Markdown, JSON
                         │                                                    │
          ┌──────────────┼────────────────┐                                   │
          ▼              ▼                ▼                                   ▼
   Reading view    Offline HTML export  Diagnostics                    Download / re-import
   (src/ui/app.ts) (src/export/exportHtml.ts)
```

## Modules

### `src/core`

- **detect.ts** — classifies raw clipboard input into `html-chatgpt`, `html-generic`, `markdown`, or `plain` (with `plain-dialogue` / `plain-text` adapter choice). Markdown signals are only checked when HTML is not substantive. Zero-width characters are stripped before detection; HTML comments/`<head>` only do not count as substance.
- **adapters/**
  - `chatgpt.ts` — ChatGPT clipboard DOM paths: explicit `[data-message-author-role]` nodes, fallback to `conversation-turn` articles, fallback to `.markdown`/`[data-testid="user-message"]` blocks, and finally generic body extraction with an explicit diagnostic. Never guesses roles without evidence.
  - `html.ts` — DOM-to-IR conversion for block/inline elements, KaTeX/MathML/MathJax extraction, code blocks (`.line` spans, language, indentation), tables (`colspan`, `rowspan`, alignment), lists and checkbox tasks, definitions/details, images, links and attachments, with a closed SVG primitive vocabulary and skip rules for unsafe elements.
  - `markdown.ts` + `markdownMath.ts` — unified/remark + remark-gfm + remark-math. Preprocessing normalizes `\[...\]`, `\(...\)`, LaTeX display environments and preserves currency pairs like `$5 to $10`; fenced code and inline code are not rewritten.
  - `plain.ts` — explicit-role plain dialogue splitting (`你说：`, `ChatGPT 说：`, `用户：`, `助手：`, `系统：`, `You said:`, etc.), fence-aware so pseudo markers inside code blocks are ignored; unmarked text stays literal with preserved line breaks.
- `recovery.ts` groups adapter blocks before normalization. See [Veracity](veracity.md).
- `types.ts` — the Conversation IR: `Conversation → messages → blocks` (paragraph, heading, list, blockquote, code, math, table, thematicBreak, mermaid, semantic) and inline nodes (text, strong, emphasis, delete, inlineCode, math, link, image, break, sub, sup, mark, kbd, attachment).
- `normalize.ts` — enforces limits, normalizes language aliases, converts `mermaid` code to mermaid blocks (or degrades to plain code at limits), marks oversized code/formulas, sanitizes links/images/attachments, merges adjacent text, trims edges, and flattens overly deep nesting.
- `sanitize.ts` — URL scheme allowlist, image/attachment classification, language normalization, DOMPurify-based sanitizers for math, highlighted code, and Mermaid SVG.
- `limits.ts` — all input/output caps in one place plus `InputLimitError`.
- `serialize/toJson.ts` — versioned export envelope (`chat-exportable/conversation`, `schemaVersion: 1 | 2 | 3 | 4`) with a validator that projects known fields and re-normalizes on import.
- `serialize/toMarkdown.ts` — deterministic Markdown serializer that escapes text, preserves math/code/tables/lists/images, and keeps unavailable attachment names in inline code.
- `conversation.ts` — orchestrator `buildConversation(raw)` returning IR + parse timings; handles JSON import short-circuit.

### `src/render`

- **renderConversation.ts** — converts IR to DOM. Both modes share the renderer. App mode adds copy/collapse buttons and the explicit “load image” control. Math via `renderMathToHtml` (KaTeX → `sanitizeMathHtml`), code via pluggable `Highlighter`, Mermaid via pluggable `mermaidRenderer` → `sanitizeMermaidSvg`. Render issues are collected into a `DiagnosticsCollector`.
- **highlighter.ts** — Shiki core with JavaScript regex engine, github-light-high-contrast/github-dark themes (`defaultColor:false` for dual-theme CSS variables), lazy per-language dynamic imports from `shiki/langs/*.mjs`. Output is sanitized by `sanitizeHighlightHtml`.
- **math.ts** — KaTeX with `trust:false`, `throwOnError:true`, `htmlAndMathml`, length caps, sanitization and an LRU-ish cache.
- **mermaid.ts** — lazy dynamic import of Mermaid, strict security level, serialized render queue, temporary off-screen container, returns SVG or error; renderer never trusts the SVG without sanitization.
- **labels.ts** — render-time localized labels shared by app and exports.

### `src/export`

- **exportHtml.ts** — builds the self-contained offline document. Uses `document.implementation.createHTMLDocument`, renders the conversation in `mode:"export"`, runs `assertSafeExportTree`, embeds `tokens.css` + `document.css` and (only if math exists) generated `katex-inline.css` with embedded fonts, sets CSP and referrer meta, and returns filename + issues + timings.
- **cea.ts**, **zip.ts** and **material.ts** — [CEA](cea.md), asset validation and portable bundles. **exportDocx.ts** and **epub.ts** handle Word and experimental EPUB output.
- **files.ts** — download helper, Markdown/JSON payload builders, clipboard copy helper, HTML file wrapper.

### `src/ui`

- **app.ts** — controller: state machine between empty and reading views, paste capture, manual paste dialog, rendering lifecycle (`renderSeq` guard against stale async renders), raw/IR/diagnostics/sessions dialogs, TOC, search, collapse/copy, export/print, locale switching, external image explicit load, confirmation dialog, PWA status, and a read-only test/benchmark hook `window.__chatExportable` (`version`, `getState()`).
- **i18n.ts** — zh/en UI strings and helpers.
- **search.ts** — text-node TreeWalker highlighter; skips UI chrome; marks up to `LIMITS.maxSearchHits`; supports wrap-around navigation.
- **sessions.ts** — legacy versioned `localStorage` session store (`chat-exportable:sessions:v1`), non-evicting quota checks, restore through JSON validation, raw-text retention without raw HTML.

### Styling and shell

- **index.html** — semantic shell: app bar, empty paste stage, reading sheet with toolbar, search bar, reading, editing and raw panes, dialogs (info with guide/diagnostics/about tabs, IR, paste, sessions, confirm).
- **src/styles/tokens.css, app.css, document.css** — design tokens (light/dark), app chrome, and document typography. `document.css` is shared with offline HTML exports; app-only controls are excluded/hidden in export mode.
- **vite.config.ts** — base `/chat-exportable/`, CSP injection on build, PWA manifest + Workbox config.
- **src/main.ts** — imports KaTeX CSS and app styles, boots `initApp()`, registers the PWA service worker in production via `virtual:pwa-register`.

## Design decisions

- **IR-first pipeline** — adapters convert input into structured data. Rendering, export and serialization consume the same IR. JSON export/import gives round-trip tests a single source of truth.
- **Defensive parsing with diagnostics** — every lossy or degraded step records an info/warning diagnostic that the UI exposes rather than silently dropping content.
- **No framework runtime** — DOM rendering uses plain `document.createElement`/text nodes, keeping untrusted text separate from executable markup.
- **Lazy heavy dependencies** — Shiki language grammars and Mermaid load on demand; the initial shell stays light.
- **Deterministic security boundaries** — sanitizers and URL checks live in `src/core/sanitize.ts` and are reused by renderer, exporter and JSON import.
- **Offline cache** — Workbox precaches the shell and caches local static assets on demand; clipboard data is never cached/sent. UI text updates when offline readiness is confirmed.

## Data flow notes

- Parse timings (`detectMs`, `parseMs`, `normalizeMs`, `totalMs`) and render timings (`renderMs`, code/math/mermaid counts) are real `performance.now()` measurements surfaced in diagnostics and `window.__chatExportable.getState()`.
- External image placeholder carries `data-ce-src` in app mode only; requesting one image or confirming a bulk load creates an `<img referrerpolicy="no-referrer">` for each request. Successful loads replace their placeholders. Export mode intentionally omits this affordance.
- Printing uses the same rendered DOM; `document.css` contains `@media print` rules for page margins, heading breaks, table wrapping, code wrapping and colors.

## Reanimation

HTML math recovery runs after adapters. Interaction recovery then groups contiguous evidence within one message. Semantic blocks optionally carry [Interaction IR v1](reanimation.md). Normalization enforces a document budget. The renderer binds a validated dependency graph to native controls. Exports reuse the same evaluator for snapshots. Build preparation emits a separate, lazy offline reader from the import-free runtime source. The mobile drawer and desktop navigation share one list and stable heading IDs.


## Empiria

The [working-copy and evidence guide](empiria.md) covers the new analysis projection. In v0.7.0 source lookup was lazy. JSON analysis is derived from normalized messages and discarded on import. Only validated blocks reach the renderer.

## Universality

Raw capture → bounded Source IR → adapter selection and explicit role evidence → semantic analysis → normalized document → versioned edits → DOM and export. The structure and identity tables are documented in [the format and transaction guide](universality.md). See [the SDK](sdk.md) for headless use. Browser-local drafts, analysis, capture and portable representations have different retention policies.

## Workstation storage and export

- The browser and SDK share acquisition.ts for explicit platform records. Source evidence stays in a WeakMap outside the semantic document. The component graph joins identities to containment, citations, visible arrows and computation inputs. UI preview workers send only the chosen paragraph.
- ui/importQueue.ts schedules validated local input. ui/organize.ts edits messages and manages selection. ui/output.ts applies scope before rendering. export/material.ts and export/cea.ts build portable output with export/zip.ts.
- ui/database.ts resolves writes only after transaction completion. ui/library.ts maintains immutable content objects and per-record version pointers in IndexedDB. An opt-in revision may include raw text and HTML, restored by `restoreCapture`. ui/backup.ts imports complete sets under fresh IDs after verification. ui/recoveryDraft.ts stores opt-in drafts separately.
