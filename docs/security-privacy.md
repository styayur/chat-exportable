# 安全与隐私（中文）

所有粘贴内容均视为不可信输入。本文档说明威胁模型、已实施的控制、离线模式隐私声明与验证方式。

## 共享设备上的对话

关闭标签页后，已保存的对话可能仍在当前浏览器的本地资料库中。换设备或清理站点数据前，请先备份需要保留的内容。若不希望图片来源网站收到请求，请保留远程图片占位符。

## 威胁模型

| 威胁 | 控制措施 |
| --- | --- |
| XSS（跨站脚本） | 解析阶段跳过 `<script>`、`<iframe>`、`<object>`、`<embed>`、`<form>`、`<input>` 等危险标签；文本通过 `textContent`/文本节点写入；数学、代码高亮与 Mermaid SVG 均经 DOMPurify 净化；不使用未净化的 `innerHTML` 处理粘贴内容 |
| 恶意 HTML 属性及事件处理器 | 解析只读取白名单属性；渲染不复制输入属性；导出前 `assertSafeExportTree` 拒绝任何 `on*` 属性、`srcdoc`、`srcset`、`formaction` 等 |
| 恶意 SVG | 粘贴 HTML 中的原始 `<svg>` 不进入页面，仅从白名单重建图元，拒绝时记录 `svg-ignored`；Mermaid 输出经 `sanitizeMermaidSvg` 移除 `<script>`、`<foreignObject>`、`<a>`、`<image>`、动画元素、`<use>`、事件属性、外部 `href`/`xlink:href` 与外部 CSS `url()` |
| `javascript:` 等危险链接 | `sanitizeHref` 只允许 `http`、`https`、`mailto` 与安全文内锚点；拒绝 `javascript:`、`data:`、`vbscript:`、`file:`、`blob:`、协议相对/相对地址、控制字符与超长 URL；被拒链接降级为文字并记录 `link-blocked`。渲染、JSON 导入、导出均复用同一校验 |
| 恶意 Mermaid 内容 | Mermaid 以 `securityLevel: strict` 运行，渲染后 SVG 强制净化；失败或超限时保留源码并显示回退，不注入原始 SVG |
| DOM Clobbering | 粘贴内容渲染进独立 `article#doc-article`，不保留输入的 `id`/`name` 作为全局命名结构；标题 id 由渲染器统一生成（`ce-h-N`），渲染结束后不向 `document` 注入输入节点；导出文档结构固定且经过安全树校验；测试夹具包含 `id="location"`、`id="document"` 等待攻击样本并断言无脚本执行、`document.location` 正常 |
| 远程图片/字体/资源泄露浏览信息 | 应用：远程图片不自动加载，只显示占位与“加载图片”按钮；仅用户显式点击后创建 `<img loading="lazy" referrerpolicy="no-referrer">`；字体全部本地打包（KaTeX 字体通过构建内联/自托管，不使用远程字体）；生产 CSP 仅允许 `connect-src 'self'`、`script-src 'self'`、`img-src 'self' data: blob: http: https:`（但默认 DOM 不产生远程图片标签）。归档 HTML：不嵌入任何远程资源，远程图片仅保留文字地址；CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`，打开后不会发起任何网络请求 |
| 超大输入导致页面冻结 | `LIMITS` 统一限制 HTML/纯文本字符数、消息数、块数、表格单元格、嵌套深度、公式数量/长度、Mermaid 数量/长度、高亮代码体积、data 图片长度、搜索命中数等；超限时抛出 `InputLimitError`、降级为纯文本或回退源码，并记录诊断；异步渲染带序号防竞态 |
| 导出文件中的脚本注入 | 归档 HTML 不含 `<script>`、事件属性或外部资源；导出前 DOM 安全审计；Markdown/JSON 导出不输出可执行 HTML；JSON 导入再次经过规范化与 URL 过滤 |
| 本地数据与隐私 | 默认内存处理。主动保存、批量保存或开启草稿才持久化内容。IndexedDB 未加密，原件与历史需单独核对。 |
| 第三方依赖 | 无远程 CDN 依赖；所有依赖在构建时打包；提供 `npm audit` 与依赖锁文件；发布前运行测试与构建检查 |

## 离线模式隐私声明

- 基础缓存包含应用外壳。常用字体和语言在后台缓存，Mermaid 和其余语言按需缓存，也可以主动下载全部资源。仅缓存本站应用资源。
- 检查器仅在用户粘贴或打开文件时读取数据。导出原始样本会包含私人内容，需主动确认。脱敏夹具用固定占位文本替换原文，舍弃属性、链接和自定义 MIME 名称。
- 应用文案会在 Service Worker 确认可用后更新为离线就绪状态；不会在未实际离线可用时宣称已支持离线。
- 点击外部链接或“加载图片”按钮会向第三方地址发起请求，属于用户主动行为，超出本站隐私边界；加载图片使用 `no-referrer`。

### 已知限制（如实说明）

- 按需资源尚未缓存时，离线渲染会保留普通代码和 Mermaid 源码。完成完整离线下载后可离线使用全部内置资源。
- 浏览器不支持 Service Worker 或预缓存被清理时，按需 chunk 需要联网加载；其余功能不受影响。
- 本地记录存储在 IndexedDB，未加密，受浏览器同源策略与设备访问控制保护。
- 站点托管在 GitHub Pages；GitHub 的服务器访问日志不由本应用控制。应用自身不发送任何会话内容。
- 打开离线 HTML 导出文件时，其中的外部链接仍可被用户点击跳转；CSP 阻止的是自动资源加载，而非用户导航。

## 安全验收用例（自动化）

- `tests/unit/sanitize.test.ts`：URL 协议、图片分类、附件分类、数学/高亮/Mermaid 净化。
- `tests/unit/detect.test.ts`：伪装/空内容/零宽字符检测。
- `tests/unit/adapters-html.test.ts` / `parse-roundtrip.test.ts`：危险链接移除、原始 SVG/脚本忽略、JSON 往返过滤。
- `tests/integration/security.test.ts`：恶意 HTML 夹具（XSS、危险链接、恶意 SVG、表单/iframe/object/embed、DOM Clobbering、KaTeX `\href`、追踪像素）、Mermaid XSS SVG、Markdown 原始 HTML 注入、超限输入、嵌套炸弹。
- `tests/integration/export-html.test.ts`：离线 HTML 无脚本/事件/表单/iframe，严格 CSP，无外部 `src`，KaTeX 条件内联。
- `tests/e2e/security.spec.ts`（Playwright）：真实浏览器中恶意输入无脚本执行、粘贴后无自动远程请求、导出文件离线打开无网络请求、CSP 生效。

## 交互 HTML

两种 HTML 均先审计静态树。交互模式将模型作为 DOM 数据属性写入，仅允许带随机 nonce 的内置脚本。禁止网络连接、动态代码、外部子资源和表单提交。重新打开时再次验证模型。采集预览仅在手动授权后读取单一控件与选中的可见文本。会话内暂存样本，请在复制后清除。[边界与限制](reanimation.md)

## New local boundaries

The CLI accepts explicit local files, refuses to overwrite outputs and never follows document links. Run it on trusted local paths. Generated reports contain document data. The optional Chromium sampler is [experimental](../capture/README.md). Source addresses and imported identity labels are untrusted metadata. History and raw clipboard contents are omitted from the portable identity table. A separate literature experiment accepts metadata supplied by callers. It makes no network call.

## v0.10.0 输入隔离

证据提取在 DOMPurify 返回的分离文档上运行。原始标签与属性不会直接挂入页面。被清除的链接或图片目标仅供现有分类器判断缺失附件与阻止原因。图形在清洗前后分别按封闭图元表校验，原图超出范围时只保留可读标签。运算符经显式分派，未知运算拒绝。源文档摘要只用于本地比对，详见 [核验与迁移](convergence.md)。

Evidence extraction uses an inert document returned by DOMPurify. Rejected drawings cannot become valid merely through sanitization. A closed set of arithmetic operations and arity checks constrain expression evaluation. Release builds use only the committed synthetic fixture set. Local capture digests, recordings and review history stay out of release artifacts.

## 工作台数据

恢复草稿会保留原始材料和编辑内容。删除记录先移入回收站，永久删除会移除不再被其他修订引用的对象。旧版 localStorage 原件保持不变。如果要清除本站所有副本，先备份所需记录，再清除浏览器站点数据。全库备份包括已保存原件、历史和回收站。脱敏副本只匹配部分邮箱和数字，仍须逐项复核。下载含附件或档案请核对文件名、内容和来源。文件摘要不证明身份。仅在本地授权场景加载资源。
