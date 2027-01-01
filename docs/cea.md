# Chat Exportable Archive 1

CEA 是未加密的 ZIP 文件。分享前检查正文、链接、附件、交互声明与诊断，默认排除剪贴板原件。SHA-256 可发现意外损坏，不能证明来源。无需在线服务，用标准 ZIP 软件解包后用文本编辑器读 document/conversation.json。陌生文件请导入应用验证，不要直接打开包内网页。

* `manifest.json` 按[清单结构](cea-v1.schema.json)声明版本、原件开关和按数组下标编号的资源。PNG、JPEG 和 UTF-8 文本合计 12 MB，最多 48 项。
* document/conversation.json 使用对话 v1–4。按内部版本验证、规范化和重建缺失的节点身份，按当前能力升级写出。未知 CEA 主版本拒绝，保留原包。
* original 为 true 时必须有 original/clipboard.html.txt 与 original/clipboard.txt，即使其中一个为空。两者均为 UTF-8。HTML 以惰性文本保存。重新解析由用户明确触发。
* provenance.json 为来源提示，preview.html 为静态内联 CSP 快照。导入不挂载预览，重新验证 IR 并渲染。SHA256SUMS 按 ASCII 路径升序列出除自身外每个条目的小写十六进制摘要、两个空格、路径与 LF。
* ZIP 默认使用 STORE（方法 0）。新版可选 DEFLATE（方法 8，raw 流）。两者均要求固定头、版本 20、时间 1980-01-01 00:00、CRC32、ASCII 固定路径、标志与属性 0、无额外字段、无注释、无数据描述符。目录记录与本地记录同序，文件间无填充。64,000,000 字节和 256 个条目为硬上限。解包前限制压缩包和展开后的总预算（均含头部），检查本地路径、方法、偏移及声明长度。分块解压受声明长度限制，核对中央目录、CRC、白名单和摘要。通用工具重新打包可能失效。
* 校验失败不会替换当前文档。请从另一份已验证副本或本地历史版本恢复。不要用新的校验和覆盖损坏证据。

## 从 v0.15.0 迁移

先备份资料库并另存旧包。v0.20 可直接导入 v0.15 的 JSON、CEA 与资料库。对新写出的图例字段、DEFLATE 和扩展，旧读者可能拒绝或降级。回到 STORE 只改变封装，不能把新语义降级成旧格式。压缩读写需要支持 deflate-raw 的 Compression Streams 实现。不支持时请在兼容环境解压为 STORE，保留原件。

以下命令从[独立 SDK](sdk.md) 的解压目录运行。若从已构建 SDK 的仓库根目录执行，将 `cli.mjs` 换成 `sdk-dist/cli.mjs`。请替换示例文件名，使用新的输出目录。

```sh
node cli.mjs --format validate --out check old.cea saved.json
node cli.mjs --format migrate --deflate --out small old.cea
node cli.mjs --format migrate --out stored small/old.cea.migrate.cea
```

迁移核验输入和输出，逐项保留内容，包含可选原件与不可信预览。分享前务必检查。普通 `--format cea` 会从工作文档重新导出，默认不带原件或扩展。不要用它替换唯一副本。

可选 manifest.extensions 支持最多 32 个键（整个 manifest 限 65536 字节），键名匹配 `^[a-z][a-z0-9-]{0,31}\.[a-z][a-z0-9-]{0,31}$`，字符串值最多 1024 个 UTF-16 代码单元。未知扩展仅作为数据返回，不解释或执行。未知清单字段和额外路径拒绝。参见[对话结构](conversation-v4.schema.json)。Schema 仅检查结构，完整验证还要检查引用、资源和各项预算。SHA-256 不提供签名、来源认证或加密。修订历史由资料库备份保留，单份 CEA 保存一个文档快照。

## 资料库备份 1

.cebackup 沿用相同的 ZIP 子集。library.json 保存 version 1 与 entries 数组，SHA256 为此文件的 64 位小写十六进制摘要。每项的 title、source、tags、star、removed、可选 progress（0 至 1）与 anchor（消息节点 ID）、related（包内零基记录下标）和 versions 描述一次备份中的记录。所有版本按记录和版本顺序连续编号，自 1 起放在 records/N.cea，各版本的 time 和 sha256 对应保存时间和该文件摘要。备份器不会递归打包备份。恢复时只接受完整集合，重新计算内容哈希并分配新记录 ID。请妥善保管未加密的包。
