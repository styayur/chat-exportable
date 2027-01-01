# Convergence · 核验与迁移 / Review and migration

本文记录 v0.10.0。自 v0.15.0 起，[本地资料库](workstation.md)可按需保留原件。当前的原件、草稿与备份规则见[安全与隐私](security-privacy.md)。

This guide describes v0.10.0. Since v0.15.0, the local library can retain originals by request. See [current storage and backup guidance](../SECURITY.md).

## 原件与恢复

- 粘贴后在“原文”核对 HTML 和纯文本。SHA-256 的输入是 UTF-8 编码的 JSON 数组 `[html,text]`，无额外空格或末尾换行。校验的是本次收到的两个字符串。导入 JSON 时，摘要对应 JSON 文件的解码文本。它不能认证作者、站点或原文件字节。会话恢复缺少完整原件时不显示摘要。
- “信息 → 诊断”显示消息、段落、证据、原始解析文本与候选行、列和显式连接数。EXACT 限于解析文本，VERIFIED 限于局部分隔、方向或层次。INFERRED 表示推断，UNRESOLVED 表示未解决。STATIC 不证明动态行为。分值是规则置信度。导入记录的来源声明未经核实。
- 将焦点移到“定位”后按回车。对照原件后可重新恢复，或选择“使用原文”保留原段落。最多撤销 32 次当前会话内的连续恢复。新导入会清空撤销栈。先保存编辑。候选未通过约束时保留当前内容。中断后可从原文重新导入。
- 单点读数默认不生成函数。在“关于”可单次主动选择乘积试算，I1 只表示假设与初值相符。编辑组件可填写有依据的公式。只有用户明确核对连接后，才可添加三条双向标注。I4 仍不自动授予。
- 手机阅读区默认铺满可用宽度。目录按钮打开抽屉，可用 Tab 导航、回车跳转和 Escape 关闭。横屏或键盘弹出时，长文本与对照区可单独滚动。桌面可折叠目录分支。
- 升级沿用 envelope 1–4、语言与 sessions:v1。保留原本已保存的假设标志、布局、原段落字段和诊断。v0.10.0 的本地记录不含原始 HTML、调度轨迹、撤销栈或未保存的编辑。预览与正式站点使用不同存储键，可通过 JSON 转移；两者共享源，无法隔离同源脚本。

## Inspect and recover

Raw shows the captured strings and the SHA-256 of UTF-8 JSON.stringify([html,text]). This identifies the received strings only. For JSON imports it covers the decoded envelope. Records saved in v0.10.0 lack the full capture. A digest cannot establish authorship.

Open Info → Diagnostics. Compare parsed text, rows, columns and explicit links. Locate focuses the corresponding block. Use original restores retained paragraphs. Undo recovery walks up to 32 consecutive changes in this session. Finish edits first. Failed constraints keep the current document. A cancellation, timeout or observer exception discards the staged paragraph changes. Reimport to try again.

EXACT concerns retained text. VERIFIED covers explicit separators, hierarchy or directions. INFERRED is a proposal. UNRESOLVED retains uncertainty. STATIC makes no behavioral claim. Scores are heuristic. Imported metadata is unverified. A static reading yields no formula by default. About offers a one-import product trial marked I1. Use Edit components for sourced equations. Only confirm connectors you have checked.

Use Tab, Enter and Escape in the mobile contents drawer. Editor and comparison panes scroll independently. Browser records retain their schema, locale, saved layout source, historical hypotheses and diagnostics. Original HTML, trace, unsaved work and undo history remain transient. Transfer JSON between preview and stable. Both sites share an origin.

## Diagnostics and limits

- reconstruction-interrupted discards the adaptive batch. reconstruction-limit and perception-limit report bounded fallbacks. Repeated tab stops beyond 96 lines may be reported for inspection only, up to 512 rows and 8192 characters.
- adaptive-layout, adaptive-edited and adaptive-unresolved distinguish automatic selection, manual changes and abstention. interaction-incomplete preserves state without deriving behavior. binding-hypothesis labels an explicitly requested trial.
- Recovery cannot reproduce absent media, hidden controls, formulas, original pixels or unknown server behavior. Keep source files separately. [SDK](sdk.md) · [CFB v7](cfb-v7.md) · [Privacy](security-privacy.md)
