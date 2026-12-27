# 工作台施工记录

## P0 数据保护

旧存储在容量不足、旧数据损坏或写入失败时拒绝保存，保留原记录。JSON 双向执行相同字符和结构预算，超限拒绝下载。文本和 HTML 上限保持不变。编辑栏可选择将草稿和原始材料保留在 IndexedDB，重新打开信息面板可恢复或删除。输入合并写入间隔 250 ms，异常断电可能丢失最后的变更。取消勾选暂停写入，已有草稿保留。

## v0.11 Acquisition

信息面板可选平台和格式，支持多选文件与拖放，按顺序导入并逐条确认写入。只在 HTML 可见正文与文本前缀唯一且完全对齐时，将空行后的额外文本作为未知角色保留。差异和缺失部分见 dual-source-difference、dual-source-tail、source-omitted、alternate-branches。使用 [可选采集器](../capture/README.md) 时需手动授权、核对可见内容。未调用平台 API。

| 来源 | 已识别的证据 | 边界 |
|---|---|---|
| [ChatGPT](https://github.com/eamonma/chatgpt-etl/blob/main/spec.md) | 作者标记、mapping 与 current_node | 只显示当前路径，其他分支需保留原件 |
| [Claude](https://carry.md/claude-exporter/) | chat_messages、sender、text 和文本段 | 无附件二进制，数组顺序保留 |
| Gemini | user-query、model-response | 保存的页面片段，未承诺 Takeout 全量 |
| [DeepSeek](https://ballpure.com/ai-models/en/deepseek-conversations-json-spec) | mapping 中的 REQUEST / RESPONSE fragments | 缺少明确当前路径的多叶树拒绝导入 |
| [Perplexity](https://service.tamu.edu/TDClient/36/Portal/KB/Article/2019/Perplexity-Exporting-Work-from-Perplexity) | 保存页域名、Markdown、可见链接 | 缺失网址不补写 |
| Qwen、Kimi、豆包、本地客户端 | 域名提示、手动来源、通用 messages 和 role/content | 未认证专有导出协议 |

使用解包后的 UTF-8 文件，单次最多 100 项。原始 JSON 数组按选中项隔离，按项重序列化，整份文件请另存。平台名仅为提示，结构测试使用合成材料。

## v0.12 Reconstruction

componentGraph 将稳定节点 ID、原始节点索引、组件容器、相同链接目标、可见箭头与表达式依赖关联。导入声明、明确证据、推断和未知分别标记。诊断面板按段在 Worker 比较候选，支持取消、重新核验与撤销。已有增量编辑路径只更新可安全映射的区块。长文档按消息和顶层块分批挂载，离屏内容交给浏览器延迟排版。保留完整 DOM 以支持全文检索、打印与辅助技术，尚无固定节点数量的虚拟窗口。HTML 净化与 DOM 解析仍在主线程。

## v0.13 Materialization

导出菜单可按消息编号（1,3-5）或顶层章节选择，附加 PNG/JPEG 和 UTF-8 文本，预览目标格式损失。ZIP 包含自包含 index.html、Markdown 与相对资源目录。静态 HTML 保持原 CSP，长文档增加可折叠目录，搜索用浏览器查找。交互 HTML 仍只使用带 nonce 的项目阅读器。DOCX 用 KaTeX 的 MathML 子集映射分数、根号、上下标，未知公式退回 TeX，增加原生脚注、图片、纵横合并及可更新目录域。PDF 依赖打印引擎，页码、书签与分页支持因浏览器而异。

## v0.14 Continuity

[CEA 1 规范](cea.md)与 [Schema](cea-v1.schema.json)。资料库迁移在同一 IndexedDB 事务中复制旧记录和写入标志。旧 localStorage 原件保留，旧记录缺少原始 HTML。内容对象由 SHA-256 寻址，每次显式保存创建历史修订，附件与原件单独去重。删除先进入回收站，确认永久删除才清理无引用对象。原件选项独立于草稿，保存新版不会消除旧版本里的敏感材料。浏览器清除站点数据可能失去全部本地内容，请定期备份。未进行独立人工审核。
