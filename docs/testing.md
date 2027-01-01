# Testing

See [CFB v1 and private acceptance](veracity.md) for additional coverage.

## Layers

1. **Unit tests** (`tests/unit/`, Vitest + jsdom)
   - `sanitize.test.ts` — URL allowlist, image/attachment classification, math/highlight/Mermaid sanitizers, text helpers.
   - `detect.test.ts` — input format detection, Markdown signals, plain dialogue markers.
   - `adapters-html.test.ts` — synthetic ChatGPT/generic HTML fixtures, KaTeX/MathML extraction, tables, lists, code, images, attachments, diagnostics.
   - `parse-roundtrip.test.ts` — synthetic Markdown and plain dialogue fixtures, math preprocessing, JSON round-trip and tamper rejection, Markdown serialization round-trip.
   - `normalize.test.ts` — IDs, limits, language aliases, Mermaid degradation, formula fallback, table clamps, deep nesting flattening, link stripping.
2. **Integration tests** (`tests/integration/`, Vitest + jsdom)
   - `render.test.ts` — DOM structure, KaTeX, fallback paths, Mermaid sanitization/fallback, external image placeholders, app vs export mode, task lists.
   - `export-html.test.ts` — offline HTML self-containment, CSP, no scripts/handlers/forms, image handling, KaTeX conditional CSS, locale chrome, file wrappers.
   - `security.test.ts` — malicious fixture, Mermaid XSS, raw HTML in Markdown, size limits, formula/table limits, nesting bomb, manifest provenance.
   - `sessions-search.test.ts` — legacy localStorage sessions (save/restore/delete/clear/quota trimming/tamper), search highlighter (wrap-around, Chinese, skip chrome, hit truncation).
   - `fixtures.test.ts` — manifest-driven regression over every fixture (`provenance`, `capturedAt`, format, adapter, min messages, roles, must-diagnose codes, no script execution).
   - `workstation.test.ts` and `tests/e2e/workstation.spec.ts` — archive handling, local library recovery and reopening a record with or without its original HTML.
   - `real-render.test.ts` — real Shiki highlighting for TypeScript/Python/Rust, unsupported language plain fallback, KaTeX matrices/probability, search over rendered content.
3. **End-to-end tests** (`tests/e2e/`, Playwright)
   - Run against the production build served by `vite preview` at `http://127.0.0.1:4173/chat-exportable/`.
   - Projects: Chromium desktop, WebKit desktop, Firefox desktop, Microsoft Edge desktop (Windows), plus specific mobile viewport tests, such as 390 × 844 in `pwa-responsive.spec.ts`. CI runs the Chromium and Firefox projects.
   - Coverage: paste flows (paste event, manual dialog, re-paste), rendering math/code/table/mermaid, TOC/search/collapse/copy, raw view, diagnostics, local sessions, exports (Markdown/JSON/offline HTML) and opening offline HTML with network blocked, print media smoke, PWA offline reload, malicious input no-execution/no-network, keyboard/accessibility (axe), dark mode, mobile layout, CSP console cleanliness.
4. **Benchmarks**
   - `scripts/bench.ts` — Node/jsdom parse + render at 10 KB / 100 KB / 1 MB with real timings and memory.
   - `scripts/bench-browser.mjs` — real browser parse + render timings at the same sizes via `window.__chatExportable` and diagnostics state.
   - Results are recorded in `docs/benchmarks.md` with environment details; numbers are never fabricated.
5. **Release and online acceptance**
   - `scripts/verify-release.mjs` — downloads public release assets, verifies checksums, opens offline HTML export artifact and checks content.
   - `scripts/online-acceptance.mjs` — checks production GitHub Pages URL: HTTP 200, title/manifest/sw, app boots, paste & render works, exports work, security smoke, PWA header/assets, base-path assets load.

## Fixtures and provenance

`tests/fixtures/manifest.json` is the source of truth for fixture metadata:

- Every fixture currently has `provenance: "synthetic"` and `capturedAt: null`.
- `chatgpt-mixed.html` and `malicious-html.html` resemble ChatGPT clipboard DOM structure and hostile input respectively, but are **hand-authored synthetic samples**, not captured from a real ChatGPT session.
- `markdown-transport.md` and `dialogue-zh.txt` cover Markdown/plain dialogue features.
- The manifest-driven test checks the declared provenance fields and expectations. Reviewers still need to verify how a sample was obtained.

## Running

Use Node.js 22.12 or later. The default suite includes Edge on Windows.

```bash
npm ci
npx playwright install chromium firefox webkit
npm test                 # unit + integration
npm run test:e2e         # build + Playwright
npm run bench            # Node/jsdom benchmark
npm run bench:browser    # browser benchmark
```

For a current production build, use `npm run test:e2e:built` to avoid rebuilding. Stop any preview already using port 4173, or set `CE_E2E_PORT` to an unused port.

## Evidence artifacts

Generated evidence lives outside git or in documented locations:

- `docs/benchmarks.md` — recorded benchmark output with date/environment.
- `docs/screenshots/` — UI and export screenshots.
- `docs/releases/vX.Y.Z.md` — release notes.
- `docs/performance-vX.Y.Z.json` — versioned synthetic measurements where available.

See [CFB v2](cfb-v2.md) for formula, sampler, security, browser and performance checks.

## Universality

Run `npm run check:evidence` to reconcile public counts. Run `npm run build:sdk`, then `npm run test:sdk` to test conversion and offline files in Chromium. On Windows, `CE_EDGE_EXECUTABLE` can point to the installed Edge binary if the default channel path is missing.

For a v0.7.0 baseline, run `npm run bench:gate -- PATH 0.7.0`, where `PATH` contains the old production build in `dist/`. The upgrade check takes the directory itself, as in `node scripts/upgrade.mjs PATH/dist 0.7.0`. See [CFB v4](cfb-v4.md) and the [measurement notes](performance-v0.8.0.md).
