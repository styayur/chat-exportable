# CFB v4 · Universality

[Raw synthetic results](cfb-v4.json) · [CFB v3 reconciliation](cfb-v3.md) · [Engineering limits](universality.md)

CFB v4 public 107/107 · holdout 11, positive 9, negative 6, unknown 1, conflict 6, boundary 10, generated 64

Run `npm run cfb:v4` to inspect every expected and actual value. `npm run check:evidence` checks v3 and v4 against both committed JSON files and the count lines in these documents. It fails on drift, including replacement of a case without a change to totals.

The 11 cases stored in [the separate evaluation file](../tests/cfb/held-out-v4.json) use synthetic multilingual quantities, source labels and role hints. They are public and reusable. The 64 seeded edits check a restricted grammar against full parsing on messages, title, statistics and analysis. Each is an edit of one short document. The ten boundary cases require fallback. Raw cases are assertions, not independent platform observations. Counts are grouped by category, with an area field per assertion.

CFB initially exposed a mismatch on introducing a model during editing. Revision provenance had leaked into model loss text. The editor now emits an interaction-edited diagnostic instead. A separate integration test caught a copied control being mistaken for a regenerated widget. Regenerated evidence now excludes all restored copies.

Additional checks are independent of the public count. Vitest exercises DOM equivalence, cancellation, 120 deterministic move/undo cases, duplicate identities, schema migration, truncated data and model conflicts. Playwright covers IME event ordering and paginated editing. In v0.8.0 the packaged SDK and five CLI modes had a separate smoke test (`npm run test:sdk`). See the [current CLI](sdk.md) for later formats. Sampler checks and offline browser tests are separate. Providing authorized Markdown paths to the local benchmark adds three private checks per input. No private output belongs in the public file.
