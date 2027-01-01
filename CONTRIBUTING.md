# Contributing to chat-exportable

Thanks for considering a contribution. This project values correctness, honesty about fidelity, and a calm reading experience over feature count.

## Ground rules

- **Never fabricate content.** Missing formula sources, attachment contents, citation URLs, or interaction data must stay missing and be surfaced explicitly (fallback + diagnostic).
- **Treat all pasted input as untrusted.** Any parsing, rendering, sanitization or export change must keep the security guarantees in [SECURITY.md](./SECURITY.md).
- **Do not weaken tests or checks to make a change pass.** Fix the cause; if a test expectation is wrong, explain the evidence in the PR.
- **Test provenance matters.** Fixtures currently in `tests/fixtures/` are synthetic and must stay labelled as such in `manifest.json`. If you add a real captured sample, only include it with clear provenance, permission, and no personal data; never pass synthetic fixtures off as real captures.
- **Measure before optimizing.** Performance claims need reproducible evidence from `npm run bench` / `npm run bench:browser`.

## Development flow

Use Node.js 22.12 or later. The browser suite runs Chromium, Firefox and WebKit. On Windows it also uses Microsoft Edge from the installed channel or `CE_EDGE_EXECUTABLE`.

```bash
npm ci
node scripts/build-katex-inline.mjs   # also runs automatically in pre-scripts
npm run check
npm test
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e:built
```

`npm run test:e2e:built` uses the build above. Run `npm run test:e2e` to rebuild before testing.

For UI or interaction changes, verify in a real browser (at least Chromium) before opening a PR, including the malicious-input fixture and the offline HTML export.

## Project layout

```
src/
  core/            detection, adapters, normalization, IR, serialization, sanitization, limits
  render/          conversation DOM renderer, KaTeX math, Shiki highlighter, Mermaid renderer
  export/          offline HTML builder and download helpers
  ui/              app controller, i18n, search, local sessions
  styles/          design tokens, app chrome, document typography
  generated/       generated KaTeX inline CSS (git-ignored)
tests/
  fixtures/        synthetic test inputs + manifest provenance
  unit/            pure logic tests
  integration/     jsdom rendering, security, export, search, sessions
  e2e/             Playwright browser tests
scripts/           build helpers, benchmarks, screenshots, release/online verification
docs/              architecture, formats, security, testing, design, releases
```

Adding a new source adapter: implement parsing into `ParsedMessage[]` (see `src/core/adapters/`), update detection in `src/core/detect.ts` and dispatch in `src/core/conversation.ts`, then add normalization tests plus a manifest-labelled fixture.

## Code style

- TypeScript strict mode, no `any` unless justified at a boundary.
- Keep the conversation IR independent from the DOM/UI framework.
- Prefer small, focused modules and deterministic functions; avoid unrelated refactors in bug-fix PRs.
- Comments should explain *why* (constraints, security invariants), not restate the code.
- Commit messages: concise summary focusing on intent; reference affected areas.

## Pull requests

1. Fork and create a branch from `main`.
2. Include tests for behaviour changes, especially security regressions.
3. Update `CHANGELOG.md` under an unreleased/next section if user-facing.
4. Ensure `npm run check`, `npm test`, `npm run build` pass locally; run `npm run test:e2e` when browser behaviour changes.
5. Describe what you verified and any remaining limitations.

## Reporting security issues

Please follow [SECURITY.md](./SECURITY.md) instead of opening a public issue with exploit details.
