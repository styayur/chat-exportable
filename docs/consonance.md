# Consonance · 结构与交互格式

## 阅读与迁移

普通粘贴仍在本地处理。浏览器能提供的 HTML 可能已经丢失计算样式、题组边界、答案或整块动态内容。若原站复制按钮只给出文字，可尝试选择正文后复制，或在授权页面使用可选的可见区域采集。请先核对原文和诊断。缺失的后台状态无法从单次复制获得。

用“编辑组件”选择节点，修订标题、文字、备注、方向、分组、顺序或题目。箭头节点可移动和改向。箭头的两端随排列位置改变，移动后请核对。选择答案并填写解析可为该题建立用户评分规则。撤销、重做、还原和本地保存沿用原有工作副本。结构区块的 ce-node 围栏用于定位，请在组件面板中修改。复杂修改失败时保留上一有效文档。若要保留编辑和选择，请导出 JSON。重新打开交互 HTML 会回到导出那一刻的状态，之后操作只在当前页面保留。

## Format contract

Use the [schema 4 envelope](conversation-v4.schema.json) with IR 1 and the existing identity table. The schema covers the envelope and structured extensions. SDK validate additionally checks legacy block fields, recursive lists and tables, identity shape, expressions and cross-field invariants. Schema 1–3 remain readable and are emitted for documents without these extensions. Consumers that only understand 1–3 should upgrade before opening a structured file. Raw capture, undo history and browser session data stay outside the envelope.

### Layout v1

A semantic block of kind layout has an ordered blocks array and layout metadata. Each block uses its document handle from nodeEntries. Nested arrays define parent, sibling order and scope. Labels and notes are plain text. Axis, alignment, emphasis, grid columns and requested span are finite values. A grid reflows with available width. A span is a preference, capped at two tracks for wide grids and one on compact screens. Stack uses a small offset. Print keeps cards together where possible. Directional horizontal flows scroll on screen and can wrap in print.

Allowed data-layout values are container, card, row, column, grid, group, flow, branch, timeline, stack, divider and metricGroup. Card, border, rounded, flex, flex-col, grid and grid-cols-N cues, a limited set of inline declarations, grouping roles and standalone arrows can also provide evidence. Layout evidence is reconstructed. No arbitrary CSS survives. Ambiguous CSS, positioned overlays, SVG paths, unlabelled geometry and diagram images cannot establish connectivity. An isolated direction glyph between two siblings occupies its own connector slot. The SDK resolves its from and to within that list, reversing for up and left, preserving the glyph for bidirectional arrows. A branch connects as one group. Inner wiring remains unknown. Missing endpoints are null. The model does not infer edges between consecutive headings. Plain-text line arrows can retain linear direction without proving parallel branches. A document allows 2,048 layout nodes including 512 connectors, at most 24 nested layout levels below the root, subject to the global budgets.

### Interaction v2

Semantic blocks can carry interaction version 2. Fields include kind, evidence, loss, controls, outputs (empty), optional local submit caption and submitted. A question owns a unique local id, prompt, kind, labels, required, min, max, step, initial and value. Radio uses a zero-based index or −1 for no selection. Multi uses a bit mask. Checkbox uses 0 or 1. Tabs select a zero-based panel. Optional panels are a parallel array of plain strings. A user key consists of a value, explanation in feedback and origin user. Imported provenance is a claim. No remote grading or trusted verification is implied. Correctness means exact selection equality. Only keyed questions count. Changing a selection clears submission. Reset restores initial values. A submit caption enables local recording with required checks. There are no jumps, timers or callbacks. A model permits 24 groups and 12 options per group. Up to 32 models per document.

| Family | I0 | I1 | I2 | I3 |
| --- | --- | --- | --- | --- |
| Quiz / form | Readable text only | Labelled choices and local state | Manually recorded visible outcomes via v1 | Explicit user rules score locally, original fidelity stays I1 |
| Tabs / disclosure | Static text | Choices with missing panels | Observed tab or switch states via v1 | Complete explicit ARIA associations and visible text panels |
| Numerical / chart | Static graphic | Captured parameters | Observed tuples | Bounded v1 equations and declared views |

I4 requires independent equivalence evidence over a stated domain and is never assigned by this reader. The version 1 expression interpreter still handles sliders, numerical inputs, derived values and sampled simulation states. Step sequences can use explicit tab states. General simulators, arbitrary chart interactions, hidden panels, free-text submission, source JavaScript, unknown scores and remote requests are outside the model.

### Transactions, performance and exports

Use updateLayout, updateComponent or updateInteraction with id, revision and origin. insertNode accepts a message or layout as the destination in both id and message. Nested moveNode and deleteNode operate within a container. Copies use fresh document handles and scoped controls. Keep the source editor for formula declarations. See [SDK](sdk.md). The incremental path indexes isolated headings and paragraphs alongside closed tilde fences, single inline code, simple math and bold text. It reparses a bounded plain or bold change, retaining other DOM nodes. It falls back for changed fences, models, lists, references, ambiguous boundaries and complex documents. Rendering supports cancellation between asynchronous stages. Full parsing still uses the main thread.

Archive HTML has no runtime. Interactive HTML audits the same static projection first, then attaches validated model data and the nonce-bound reader. Markdown is linear, with explicit layout markers and selected labels. PDF uses print styling. JSON preserves layout, lineage and interaction state. Global input limits still apply to reimport.

Diagnostics include layout-recovered, connector-unknown, layout-invalid, layout-limit, component-recovered, component-partial, component-incomplete and component-edit. Inspect source hints in the component editor and the information panel. Unknown or ambiguous groups may retain text only.
