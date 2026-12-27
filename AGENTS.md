# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project

chat-exportable is a local-first Vue-free static web app (TypeScript + Vite) that renders pasted AI conversations into a clean document and exports them as self-contained offline HTML, Markdown, JSON, or PDF via browser print. Production: https://styayur.github.io/chat-exportable/ (GitHub Pages, base path `/chat-exportable/`). Repository: https://github.com/styayur/chat-exportable.

## Commands

- Install: `npm ci` (lockfile must stay in sync)
- Type-check: `npm run check`
- Unit/integration tests: `npm test` (Vitest + jsdom; setup in `tests/setup.ts`)
- Build: `npm run build` (runs `tsc --noEmit` then Vite; generates `src/generated/katex-inline.css` in prebuild)
- E2E: `npm run test:e2e` (Playwright; expects `npm run build` first, uses `vite preview` on port 4173 with base `/chat-exportable/`)
- Benchmarks: `npm run bench`, `npm run bench:browser`

## Architecture rules

- Pipeline: Clipboard → format detection (`src/core/detect.ts`) → adapter (`src/core/adapters/*`) → normalization (`src/core/normalize.ts`) → Conversation IR (`src/core/types.ts`) → DOM rendering (`src/render/renderConversation.ts`) → export (`src/export/*`).
- Conversation IR must remain UI- and DOM-framework independent; adapters emit `ParsedMessage[]` blocks/inlines only.
- Missing source data (formula TeX, attachment content, citation URLs, interaction data) must never be fabricated. Degrade explicitly and record a diagnostic.
- Diagnostics codes are user-visible and tested; add them via `DiagnosticsCollector` (`warn`/`info`) and mention in docs/tests where relevant.

## Security invariants (do not regress)

- Treat all pasted input as untrusted. Never inject unsanitized HTML: use `sanitizeHref`, `sanitizeMathHtml`, `sanitizeHighlightHtml`, `sanitizeMermaidSvg`, or text nodes/DOM APIs.
- No execution of pasted JavaScript, no event handler attributes, no `<script>`/`<iframe>`/`<object>`/`<embed>`/`<form>` from input, no raw SVG from input.
- Remote resources are never fetched automatically. Remote images render as placeholders; only the explicit “load image” click creates an `<img>` with `referrerPolicy="no-referrer"`. Fonts/styles must not be loaded from remote origins.
- Archive HTML exports: inline CSS only, no scripts, no external subresource `src`, CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`, and `assertSafeExportTree` must pass.
- Respect `LIMITS` in `src/core/limits.ts`; large/hostile inputs must degrade or throw `InputLimitError`, not hang.
- Do not add analytics, telemetry, remote fonts, CDNs, or backend calls. The app CSP (`vite.config.ts`) forbids scripts from other origins and network connections except self.

## Testing and evidence rules

- Do not delete tests, skip checks, or suppress known serious defects to finish a release.
- Fixtures are synthetic unless explicitly marked otherwise. `tests/fixtures/manifest.json` must declare `provenance` and `capturedAt`. Never describe synthetic fixtures as real captured ChatGPT clipboard samples.
- Performance numbers must come from actual `npm run bench*` runs and be recorded with environment details; never invent them.
- UI changes: verify in a real browser (Playwright) and check keyboard/a11y basics.

## Environment notes (Windows dev sandbox)

- Bash is Git Bash. A shell startup `fnm` message may appear; use semicolons instead of `&&` after `cd` if chaining.
- Reliable Node path in this sandbox: `/d/apps/runtimes/Node/node-versions/v26.14.0/installation` (add to PATH and `hash -r`). `node_modules` should be installed with `npm ci`/`npm install`; avoid running concurrent npm installs against the same `node_modules`.
- Build/temp artifacts prefer the E: drive. Keep the working tree clean before release; do not commit `node_modules/`, `dist/`, `src/generated/`, test reports, or acceptance temp files.

## Release process

- Use ZeroVer indefinitely (0.x.y). Development milestones use recoverable commits with Chinese summaries. Every published version gets a real tag (`vX.Y.Z`), release notes in `docs/releases/vX.Y.Z.md`, a GitHub Release with built site assets, and passing CI.
- Keep the current GitHub Latest stable until the new release passes all gates. Never move or delete a published tag; if a release pipeline fails after tagging, fix forward with a new patch/minor version.
- GitHub Pages deploys from `main` via Actions (`pages` build type); production must match the final release commit.

Interactive HTML must preserve the archive audit and only run the project reader with nonce CSP. Never include input in script source. See docs/reanimation.md.
