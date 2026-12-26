# CFB v7 · Perception

Run npm run cfb:v7. tests/cfb/v7.json was frozen before implementation. Each row is one independent, authored paragraph with a primary label or null. The optional last value is the reference column count for recoverable structure. Dev, validation and test contain separate texts. These small synthetic contrasts reuse structural cues across splits. They measure implementation coverage, with no claim to external validity. No private data is required in CI.

The held-out set has 18 positive and 30 negative rows. Detection is binary, plus a separate check of the primary label. A second correct label cannot compensate for a missing primary label. Precision and recall must each reach .95, false positive rate at most .01. tests/cfb/v7.json is pinned by SHA-256. Keep misses in the denominator. For the untyped experimental classifiers only the binary metrics apply.

[Results](cfb-v7.json) show 18 true positives and 30 true negatives. Removing repetition, structure or explicit damage cues reduces F1 to .714, .800 or .875 respectively. Density, two-centroid classification, six iterations of k-means, distance outliers and shallow ordered tree distance achieved F1 between .48 and .56. None of these alternative classifiers was enabled by default. Shortness alone gives too many false alarms.

SDK detectLoss(text, registry?) yields typed evidence and heuristic confidence. perceive(messages) returns zero-based message and block locations. The loss-* diagnostic aggregates repeats at the first location. Analysis is limited to simple paragraphs of at most 8192 characters and 96 lines, 250000 inspected characters and 128 findings groups per document. The perception-limit diagnostic records budget exhaustion. Code blocks, rich inlines and existing semantic trees are outside this detector. Confidence is a heuristic score, not a calibrated probability.

## 7.2 · Consolidation

Run npm run cfb:blind. Two shuffled synthetic panels each have 105 inputs, with separate SHA-256-pinned answer files. Predictions run before the corresponding reference is read. Random multilingual names and labels were generated before scoring. The author knows the families. This is a programmatic holdout with shared templates, without independent human adjudication. The results do not estimate real-world performance.

The [first read](cfb-v7-first.json) found 40 of 45 anomalies. Five long grids were outside the detector bound. All stayed unchanged. The first panel became a regression set. A second panel with different strings, sizes and arrow directions was pinned before the bounded inspection change. [Results](cfb-v7-blind.json) report each separately. Both now score 45 TP, 60 TN, 0 FP and 0 FN. The 15 recoverable cases require exact rows, directed endpoint pairs or parent indices with labels. Thirty require abstention, covering incomplete functions, malformed indentation, dangling endpoints, truncated TeX, ragged rows and over-limit grids. Abstentions count detected anomalies without selected output. Misses stay separate.

The fixed control admits only aligned grids from the same proposal pool. Grid-only gives 5/15. With either adjacency or indentation disabled the result is 10/15. The full selection gives 15/15. This measures selection coverage under identical budgets, inputs and thresholds. It does not compare latency or certify visual equivalence. No variant made an incorrect selection. Each full run had 0/60 normal triggers and 30/45 active abstentions.

两组均为合成样本，按程序隔离答案。首轮漏报 5 个超长表格，保留原记录。复核组识别正确 105/105，可恢复结构正确 15/15，错误恢复 0/15，正常误触发 0/60，检出后放弃 30/45。按所有异常计，正确恢复为 15/45。外部真实语料总体表现未知。
