# Security Policy

## Reporting a vulnerability

[Report a vulnerability privately](https://github.com/styayur/chat-exportable/security/advisories/new). Do not open a public issue containing exploit payloads or steps that could put users at risk.

Please include:

- A description of the issue and impact.
- Minimal steps to reproduce the issue, preferably with synthetic input. For identity, editing, CLI or sampler issues, include the input channel and schema. Keep private reports and real clipboard contents out of public discussions.
- Affected version / commit and browser.
- Whether the issue affects the app, the offline HTML export, or both.

We aim to acknowledge reports within a few days and will credit reporters unless they prefer otherwise.

## Supported versions

Security fixes target the [latest stable release](https://github.com/styayur/chat-exportable/releases/latest). Include the affected version or commit and a minimal, redacted example.

## Security model in brief

chat-exportable is a static, client-side application with no backend and no account system. Its main security responsibilities are:

1. **Untrusted input handling** — clipboard HTML/plain text/Markdown may be attacker-controlled. It is sanitized during parsing and never executed.
2. **No automatic remote requests** — pasted content must not leak reading activity via remote images, fonts, styles, or other subresources.
3. **Safe exports** — archive HTML contains no scripts or automatic remote loads. Markdown and JSON are data for other tools. Treat them as untrusted when rendering.
4. **Bounded resource usage** — oversized or deeply nested input must fail gracefully without freezing the page.
5. **Local-only data** — clipboard content stays in the browser unless the user explicitly exports or enables local saving.

Implemented controls include:

- DOMPurify-based sanitization of math fragments, highlighted code HTML, and Mermaid SVG output.
- URL scheme allowlist for links (`http`, `https`, `mailto`, safe fragments); `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, relative and control-character URLs are rejected or stripped.
- Images classified as: embedded raster `data:` (allowed, size-limited), remote `http(s)` (placeholder until the user requests one image or confirms a bulk load, never fetched for export), or blocked (anything else, including SVG data URLs).
- Only supported SVG primitives can be reconstructed. Raw SVG, script, iframe, object, embed, form controls, media/canvas, and other dangerous tags are ignored during parsing with diagnostics.
- DOM clobbering exposure is avoided by rendering sanitized content into a dedicated article container without injecting untrusted HTML directly; named/id nodes from input are not preserved as active document structure.
- Mermaid source is rendered in a sandboxed/isolated flow and the resulting SVG is sanitized: scripts, `foreignObject`, animation elements, `use`, images, links, event attributes, external references and unsafe CSS URLs are removed.
- Input and output limits (HTML/plain text size, message/block counts, table cells, nesting depth, formula count/length, Mermaid count/length, data image size, rendered SVG size, search hits, local storage size) prevent resource exhaustion.
- The production app ships with a strict Content-Security-Policy: scripts only from self; no objects/frames; connections only to self; no form submissions; external images are permitted only as explicit user-initiated loads (the default render creates no external `<img>`).
- Archive HTML exports contain no scripts, no external subresource attributes, and a CSP of `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`. An export-time DOM audit rejects unsafe tags/attributes/URLs.
- Interactive HTML permits one nonce-authorized local reader. Input data stays in DOM attributes and passes the [runtime validator](docs/reanimation.md) on load. It cannot supply script source.
- JSON import validates and normalizes the data, filtering unsafe URLs. Markdown can retain image URLs. Another viewer may fetch them automatically.

## Privacy statement

- By default, **no clipboard content is uploaded**. There is no analytics, no telemetry, no tracking scripts, and no third-party requests in the app shell.
- The app is served as static files from GitHub Pages. Standard web-server access logs at GitHub are outside the app's control; the app itself makes no requests with conversation data.
- The service worker caches the app shell for offline use. Conversations stay in memory by default. Saved records and optional recovery drafts use IndexedDB. Drafts can contain originals. If you enable originals under **Export → Range & files** before saving a record, its revision can include the original text or HTML. Reopen the record and check **Raw**. Older records may remain in `localStorage`. Library backups include saved originals, revisions and trash, so check them before sharing.
- Clicking an external link or explicitly loading an external image navigates/fetches to that third-party address, which is outside this app's privacy boundary. Loaded external images use `referrerPolicy="no-referrer"`.
- Offline HTML files make **no network requests** at all when opened, enforced by CSP; external links remain clickable only when you choose to follow them.

## Out of scope

- Vulnerabilities in the user's browser, OS, or extensions.
- Content of third-party websites opened via links.
- Physical access to the user's device or browser profile (the app does not encrypt the local library).
- Denial of service from extremely large exports via browser print dialog beyond documented limits.

See [docs/security-privacy.md](./docs/security-privacy.md) for the Chinese-language threat model and acceptance evidence pointers.
