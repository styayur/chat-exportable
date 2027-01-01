# Adaptation · v0.10.0-beta.1

[Detection protocol](cfb-v7.md) · [Candidate model](reconstruction.md) · [SDK](sdk.md)

The default scheduler selects algorithms by findings, limits attempts to six per paragraph or two above 48 lines and rejects inconsistent quantities, invalid trees, oversized grids and incomplete graph endpoints. It budgets 250000 inspected characters and 100 ms of recovery time per import. Checks occur between bounded operations on the main thread. It does not preempt a running call. A session caches up to 24 regions and records at most 128 anomalous regions plus a budget marker. Neither the cache nor user content is shared between imports. No online training, external model, new worker, remote resource loader or script interpreter is involved.

Use About to configure future imports. Diagnostics shows up to 64 regions, with scheduling traces for a fresh parse. Locate focuses the rendered block. Compare the parsed snapshot against the candidate rows. A manually confirmed layout applies only to that region. The bidirectional option records three group links supplied by the reader. Never select it without checking a reference. A single reversal returns to the previous document. A JSON import displays historical source claims without offering to replace the current content from them. Save edits before reviewing a recovery.

## Trust

Content EXACT refers to the retained parsed text snapshot. Layout VERIFIED covers validated explicit breaks, glyphs or indentation only. Visual similarity is a constraint proxy, not a pixel measurement. An inferred grouping carries INFERRED. Dynamic equivalence is not assessed by these paragraph algorithms. Behavior is STATIC. Missing structure stays UNRESOLVED. Existing control models keep their own evidence, editable hypotheses and interaction grades. Missing media, colour meaning, unavailable TeX and unobserved functions are never invented.

## Research

Run npm run cfb:v7, npm run bench:lab and npm run bench:adaptive. The last command exercises the fixed test set repeatedly, reports process peak RSS, GC samples and latency quantiles, and tests a restricted AST completion against independent checks. Set CE_SOAK_ROUNDS for a longer run. The offline cost model missed a target in the 48-row comparison. The production routing rules invoked candidate paths for 13 rows and covered all ten target structures. This is a small, developer-authored test, with no population estimate. Published CFB artifacts use synthetic data only.

## Deployment

For this pre-release the workflow also built a second archive with `CE_BETA_PREVIEW=1`. The beta repository is separate. Both projects use the same GitHub Pages origin. Scoped service workers, separate cache names and separate local storage keys keep normal use independent. This does not establish a security boundary against other scripts on the same origin. During this beta, the stable site and GitHub Latest stayed on v0.9.1. For the current version, see [Releases](https://github.com/styayur/chat-exportable/releases/latest).
