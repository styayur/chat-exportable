# Changelog

See [GitHub Releases](https://github.com/styayur/chat-exportable/releases) for tagged builds and release assets.

## v0.20.3

- 修正中英文保存与恢复提示，说明默认记录、可选原件和旧版本的区别。[发行说明](docs/releases/v0.20.3.md)
- Clarify which saved revisions include original text or HTML. Storage and export formats are unchanged.
- 减少首次渲染 TypeScript 和 TSX 时整行显示为单一颜色的情况。
- Warm up the TypeScript and TSX grammars so the first line is less likely to appear in a single color.

## v0.20.2

- 复制消息、对话或诊断信息失败时，提示检查剪贴板权限。导出错误仍单独显示。
- 说明本地记录和原始剪贴板 HTML 的区别，补充保存和加载图片失败时的处理方法。[发行说明](docs/releases/v0.20.2.md)

## v0.20.1

- “关于”新增对应源码、构建提交、许可边界、第三方通知、发行与安全入口。
- 应用随附 AGPL-3.0-only 许可，独立 SDK 继续采用 MIT。历史 MIT 版本及用户内容的权利不变。[发行说明](docs/releases/v0.20.1.md)

## v0.20.0 — Interoperability Stable

- 关联图例、图形和图文条目，按节点编辑，增加可重建的资料库索引及长文本分页。
- DOCX、打印和实验性 EPUB 共用文档模型。CEA 1 增加可选压缩、扩展和校验迁移。
- [Release notes](docs/releases/v0.20.0.md) · [Compatibility, measurements and limits](docs/interoperability.md)

## v0.15.0 — Workstation Stable

- 资料库迁至 IndexedDB，保留旧记录。新增可选草稿、修订、回收站、校验和备份，JSON 读写统一容量上限。
- 文件队列支持平台结构与可选原件，新增 CEA、资源包、消息级整理、导出范围、Word 原生公式子集和离线 SDK/CLI。
- Adds a local library, source-aware imports, revision recovery, portable CEA archives, selection and attachment export. [Release notes](docs/releases/v0.15.0.md) · [迁移与限制](docs/workstation.md)

## v0.10.1 — Fidelity Stable

- 保留组件归属、行内引用与来源数量。阅读导出不再附加恢复警告。新增本地 Word 导出与 RFB v1。
- Preserve explicit groups, inline citations and source counts. Keep recovery warnings in diagnostics. Add local DOCX export and [RFB v1](docs/rfb-v1.md).
- [发行说明 / Release notes](docs/releases/v0.10.1.md)

## v0.10.0 — Convergence

正式发布。本机捕获摘要、可逆段落恢复、静态读数与试算隔离、移动端全宽工作区。保留 envelope 1–4 和历史假设标记。详见 [发行说明](docs/releases/v0.10.0.md)。

Stable release. Includes pre-extraction sanitization, closed expression dispatch and bounded inspection of long grids. [Help and migration](docs/convergence.md) · [SDK](docs/sdk.md)

## v0.10.0-rc.1 — Consolidation

- 捕获摘要、整批中断回滚、原始段落还原与连续撤销。静态读数仅在主动选择后试算。
- Mobile workspace, recovery comparison, explicit hypothesis trials, read-only imported claims, two frozen synthetic panels and deployment by verified digest.
- [帮助 / Help](docs/convergence.md) · [Release](docs/releases/v0.10.0-rc.1.md)

## v0.10.0-beta.1 — Adaptation

独立分支预发行。稳定站点继续使用 v0.9.1。参见 [v0.10.0-beta.1](docs/releases/v0.10.0-beta.1.md) · [CFB v7](docs/cfb-v7.md)

## v0.10.0-alpha.2 — Reconstruction

独立分支预发行。稳定站点继续使用 v0.9.1。参见 [v0.10.0-alpha.2](docs/releases/v0.10.0-alpha.2.md) · [CFB v7](docs/cfb-v7.md)

## v0.10.0-alpha.1 — Perception

独立分支预发行。稳定站点继续使用 v0.9.1。参见 [v0.10.0-alpha.1](docs/releases/v0.10.0-alpha.1.md) · [CFB v7](docs/cfb-v7.md)

## 0.9.1 · Fidelity

- Read visible saved response boundaries, nested metric grids, themed proportions and progress.
- Preserve numeric control state and uncertain steps. Support editable expressions and clearly marked product hypotheses.
- Separate private and synthetic [CFB v6](docs/cfb-v6.md) evidence. See [release notes](docs/releases/v0.9.1.md).

## 0.9.0 · Consonance

- Preserve nested layouts, labelled cards and explicit directional connectors before HTML flattening.
- Add local choice groups, conditional text panels, validation, reset and user-authored answer keys. Include adjacent structured content beyond the first Markdown region.
- Extend revision history, the SDK, the CLI and the visible-selection sampler. Reuse closed Markdown blocks during local edits.
- Introduce schema 4 for new extensions and [CFB v5](docs/cfb-v5.md) for public synthetic evidence. See [release notes](docs/releases/v0.9.0.md).

## 0.8.0 · Universality

- Added document-scoped identities, provenance, guarded transactions, undo and redo, and a compatible JSON identity extension.
- Indexed raw structure during import. Generalized source labels and complementary metrics. Added explicit role hints, parameter aliases and pi.
- Added incremental Markdown editing for isolated text, paged textarea input, composition handling and per-render code reuse.
- Added an ESM SDK with a headless CLI, an optional scoped Chromium sampler preview, CFB v4 and machine-checked benchmark counts.
- Documented offline behavior, limitations and the private/public split of CFB v3 in [the release notes](docs/releases/v0.8.0.md).


## [0.7.0](docs/releases/v0.7.0.md) · Empiria

- In-memory editor with desktop preview, source comparison, undo and line-level corrections.
- Evidence inspector, numeric parser, section tree, metric and reference analysis.
- Explicit parameter units, bounded adaptive sampling and discrete multi-control replay.
- CFB v3, offline editing checks and an editable synthetic sample.

## [v0.6.0] — Reanimation — 2026-12-21

- Persistent desktop contents and a mobile drawer with heading tracking.
- Split HTML math recovery, bounded formula reconstruction and discrete replay.
- Interactive HTML with an offline project reader. Script-free archives remain the default.
- Schema 3, CFB v2, manual sampler preview and versioned offline cache.
- [Usage and limitations](docs/reanimation.md) · [Performance](docs/cfb-v2.md)

## [v0.5.0] — Veracity — 2026-12-21

- Recover grouped metrics, explicit comparisons, citations, static controls, supported geometry and data-backed charts. Preserve partial labels with diagnostics.
- Normalize transported math and isolate rendered Mermaid CSS outside code. Exclude scores from the document outline.
- Simplify paste and reading views. Add file import, a private clipboard inspector and opt-in full offline downloads.
- Add schema 2 for rich messages, retain schema 1 import and simple exports, and introduce Conversation Fidelity Benchmark v1.
- Reuse the patched KaTeX dependency and update Workbox's build-time glob resolution.

## [v0.4.0] — Portability — 2026-12-21

### Added

- Self-contained offline HTML export: inlined style sheet, conditional KaTeX CSS with embedded fonts, highlighted code, sanitized Mermaid SVG, embedded raster data images, visible placeholders for remote media, strict CSP meta, zero scripts, and an export-time DOM safety audit.
- Standard Markdown export and structured JSON export with a versioned schema (`chat-exportable/conversation`), plus JSON re-import through the paste pipeline.
- Browser print / Save as PDF flow with print-optimized pagination, table overflow wrapping, code wrapping, and color preservation.
- PWA support: web app manifest, generated icons, Workbox service worker for offline reload, offline-ready status reflected in the UI.
- Cross-browser Playwright projects (Chromium, Firefox, Microsoft Edge) and mobile viewport coverage.
- Benchmarks for 10 KB / 100 KB / 1 MB inputs in Node/jsdom and real browser, plus bundle-size reporting.
- Release verification and online acceptance scripts, release workflow, and complete user/developer documentation.

### Security

- Production build CSP restricts scripts to self, blocks objects/frames/forms, and limits network connections to self.
- Offline HTML exports never include scripts or event handlers and cannot trigger automatic network requests (`default-src 'none'`).
- External images in the app are only fetched after an explicit user click, with `no-referrer` and lazy loading.
- Export-time assertion rejects unsafe tags, attributes, non-embedded `src`, unsafe URLs, and external CSS URLs.

## [v0.3.0] — Dialogue — 2026-12-21

### Added

- Multi-turn conversation IR with explicit roles (`user`, `assistant`, `system`, `tool`, `unknown`); roles are only assigned from explicit markers.
- Plain-text dialogue adapter for explicit role labels (`你说：`, `ChatGPT 说：`, `User:`, `Assistant:`, etc.), preserving preambles and not splitting inside code fences.
- Table of contents generated from rendered headings, with keyboard-accessible navigation.
- In-page full-text search with case-insensitive matching, Chinese support, hit count, next/previous navigation, `aria-current`, and truncation limits.
- Per-message collapse/expand and copy controls in the reading view.
- Raw view (clipboard plain text and clipboard HTML) with copy action.
- Optional local session history with save, restore, single delete, and clear-all; graceful handling of quota and corrupted storage.
- Conversation JSON import/export and extensible adapter interfaces.

## [v0.2.0] — Fidelity — 2026-12-21

### Added

- ChatGPT clipboard HTML adapter handling role nodes, conversation turns, `.markdown` content blocks, and fallback extraction without inventing roles.
- Deterministic KaTeX / MathML / MathJax LaTeX extraction from annotations; visible-text fallback with `math-annotation-missing` diagnostic when no source exists.
- Fidelity fixes for nested lists, task items, complex tables (`colspan`, `rowspan`, alignment), code indentation and language metadata, blockquotes, and links.
- Mermaid fence detection, lazy rendering, SVG sanitization, and source-preserving fallback.
- Image classification (remote / embeddable raster data / blocked) and attachment classification (`sandbox:`/`file:` and OpenAI file hosts).
- Diagnostics panel with parse/render diagnostics and copyable JSON; IR inspection dialog.
- Security hardening: DOMPurify-based sanitizers, URL scheme allowlist, SVG and Mermaid sanitization, unsafe HTML removal, DOM clobbering mitigation, and input/render limits.
- Synthetic fixture regression suite with explicit provenance metadata.

## [v0.1.0] — Genesis — 2026-12-21

### Added

- Initial project scaffold: TypeScript + Vite, Terics-inspired minimal reading interface.
- Global paste capture (`paste` event) for clipboard HTML and plain text, plus manual paste dialog.
- Format detection between ChatGPT HTML, generic HTML, Markdown, plain dialogue, and plain text.
- Markdown parsing via unified/remark (GFM, math), structured Conversation IR, normalization, and rendering.
- KaTeX math rendering, Shiki syntax highlighting, GFM tables, task lists, strikethrough, blockquotes, links, images.
- Bilingual (中文 / English) UI, system dark mode, empty/reading states, re-paste and clear actions.
- Unit and integration test setup, CI workflow, and GitHub Pages deployment workflow.

[v0.6.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.6.0
[v0.5.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.5.0
[v0.4.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.4.0
[v0.3.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.3.0
[v0.2.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.2.0
[v0.1.0]: https://github.com/styayur/chat-exportable/releases/tag/v0.1.0
