# CFB v5 · Consonance

[Machine-readable observations](cfb-v5.json) · [Previous public cases](cfb-v4.md) · [Document contract](consonance.md)

Run npm run build:sdk, then npm run cfb:v5 with Playwright Chromium installed. The runner loads the built SDK, exports an offline document, disables networking and exercises actual controls. Every check includes the dimension, expected observation, actual observation and outcome. A failure exits nonzero. The measurements are case assertions, with no aggregate fidelity score.

| Dimension | What is compared |
| --- | --- |
| Text | Exact multilingual node labels |
| Hierarchy | Parallel cards inside their grid |
| Spatial | Non-overlap at five widths and side-by-side placement at wide widths |
| Structural | Connector identity and endpoints, ambiguous controls, reverse direction, historical envelopes, ID round trip and audit |
| Visual | Accent stripe and horizontal overflow at 320, 390, 768, 1024 and 1440 px |
| State | Unanswered radio group, captured checks and independence |
| Behavioral | Mandatory question, keyboard selection, submit, reset and offline isolation |

All 30 observations passed locally on the public synthetic corpus. Visual checks measure specific properties. They do not measure resemblance to a vendor screenshot. The separate Playwright suite checks undo, redo, user scoring, offline input state, accessibility and export paths. Vitest exercises rejection, unknowns, copies, atomic edits and bounds.

## Provenance

These public inputs were authored or assembled under the MIT license in v0.9.0. See the [current scope by path](../LICENSING.md). No personal content or redaction is involved. No real capture date applies. The [fixture manifest](../tests/fixtures/manifest.json) identifies the synthetic architecture and quiz, with separate numerical and scientific examples. The main v5 HTML and generated hostile variant were hand-authored on 2026-12-26. The separately stored [evaluation case](../tests/cfb/held-out-v5.json) was written after the initial recovery rules and was not used to choose them. It is a developer-authored synthetic holdout without external review. Legacy 1–3 shapes are regenerated from sample inputs, with earlier fixture provenance retained. Older tests remain in CI. CFB v1–v4 alone did not require explicit endpoint comparison or an independently operated multi-question form.

No authorized clipboard HTML or visible DOM for the reported originals was supplied or found in the earlier acceptance folders. Real denominators are null. Private reports from earlier Markdown work cannot substitute for those samples. Keep original files, consent, capture date, scope, redaction log and raw results outside this repository. No platform success percentage or I4 equivalence follows.

本轮仅验证公开合成场景。箭头逐条比对，控件使用真实浏览器操作，视觉项只覆盖规定属性。历史 Markdown 记录没有计入本轮原始网页验证。
