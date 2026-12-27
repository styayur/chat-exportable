# Chat Exportable Archive 1

CEA 是未加密的 ZIP 文件。分享前检查正文、链接、附件、交互声明与诊断，默认排除剪贴板原件。SHA-256 可发现意外损坏，不能证明来源。无需在线服务，用标准 ZIP 软件解包后用文本编辑器读 document/conversation.json。陌生文件请导入应用验证，不要直接打开包内网页。

* [manifest.json](cea-v1.schema.json) 声明版本、原件开关和按数组下标编号的资源。PNG、JPEG 和 UTF-8 文本合计 12 MB，最多 48 项。
* document/conversation.json 使用对话 v1–4。按内部版本验证、规范化和重建缺失的节点身份，按当前能力升级写出。未知 CEA 主版本拒绝，保留原包。
* original 为 true 时必须有 original/clipboard.html.txt 与 original/clipboard.txt，即使其中一个为空。两者均为 UTF-8。HTML 以惰性文本保存。重新解析由用户明确触发。
* provenance.json 为来源提示，preview.html 为静态内联 CSP 快照。导入不挂载预览，重新验证 IR 并渲染。SHA256SUMS 按 ASCII 路径升序列出除自身外每个条目的小写十六进制摘要、两个空格、路径与 LF。
* ZIP 规范子集使用 STORE、版本 20、时间 1980-01-01 00:00、CRC32、ASCII 固定路径、标志与属性 0、无额外字段、无注释、无数据描述符。目录记录与本地记录同序，文件间无填充。64,000,000 字节和 256 个条目为硬上限。先拒绝压缩、越界、重复和未知路径，再逐字节核验中央目录与 CRC。通用工具重新打包可能失效。
* 校验失败不会替换当前文档。请从另一份已验证副本或本地历史版本恢复。不要用新的校验和覆盖损坏证据。

## 资料库备份 1

.cebackup 沿用相同的 ZIP 子集。library.json 保存 version 1 与 entries 数组，SHA256 为此文件的 64 位小写十六进制摘要。每项的 title、source、tags、star、removed、可选 progress（0 至 1）、related（包内零基记录下标）和 versions 描述一次备份中的记录。所有版本按记录和版本顺序连续编号，自 1 起放在 records/N.cea，各版本的 time 和 sha256 对应保存时间和该文件摘要。备份器不会递归打包备份。恢复时只接受完整集合，重新计算内容哈希并分配新记录 ID。请妥善保管未加密的包。
