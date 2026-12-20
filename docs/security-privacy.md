# 安全与隐私（中文）

所有粘贴内容均视为不可信输入。本文档说明威胁模型、已实施的控制、离线模式隐私声明与验证方式。

## 威胁模型

| 威胁 | 控制措施 |
| --- | --- |
| XSS（跨站脚本） | 解析阶段跳过 `<script>`、`<iframe>`、`<object>`、`<embed>`、`<form>`、`<input>` 等危险标签；文本通过 `textContent`/文本节点写入；数学、代码高亮与 Mermaid SVG 均经 DOMPurify 净化；不使用未净化的 `innerHTML` 处理粘贴内容 |
| 恶意 HTML 属性及事件处理器 | 解析只读取白名单属性；渲染不复制输入属性；导出前 `assertSafeExportTree` 拒绝任何 `on*` 属性、`srcdoc`、`srcset`、`formaction` 等 |
| 恶意 SVG | 粘贴 HTML 中的原始 `<svg>` 直接忽略并记录 `svg-ignored`；Mermaid 输出经 `sanitizeMermaidSvg` 移除 `<script>`、`<foreignObject>`、`<a>`、`<image>`、动画元素、`<use>`、事件属性、外部 `href`/`xlink:href` 与外部 CSS `url()` |
| `javascript:` 等危险链接 | `sanitizeHref` 只允许 `http`、`https`、`mailto` 与安全文内锚点；拒绝 `javascript:`、`data:`、`vbscript:`、`file:`、`blob:`、协议相对/相对地址、控制字符与超长 URL；被拒链接降级为文字并记录 `link-blocked`。渲染、JSON 导入、导出均复用同一校验 |
| 恶意 Mermaid 内容 | Mermaid 以 `securityLevel: strict` 运行，渲染后 SVG 强制净化；失败或超限时保留源码并显示回退，不注入原始 SVG |
| DOM Clobbering | 粘贴内容渲染进独立 `article#doc-article`，不保留输入的 `id`/`name` 作为全局命名结构；标题 id 由渲染器统一生成（`ce-h-N`），渲染结束后不向 `document` 注入输入节点；导出文档结构固定且经过安全树校验；测试夹具包含 `id="location"`、`id="document"` 等待攻击样本并断言无脚本执行、`document.location` 正常 |
| 远程图片/字体/资源泄露浏览信息 | 应用：远程图片不自动加载，只显示占位与“加载图片”按钮；仅用户显式点击后创建 `<img loading="lazy" referrerpolicy="no-referrer">`；字体全部本地打包（KaTeX 字体通过构建内联/自托管，不使用远程字体）；生产 CSP 仅允许 `connect-src 'self'`、`script-src 'self'`、`img-src 'self' data: blob: http: https:`（但默认 DOM 不产生远程图片标签）。导出 HTML：不嵌入任何远程资源，远程图片仅保留文字地址；CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`，打开后不会发起任何网络请求 |
| 超大输入导致页面冻结 | `LIMITS` 统一限制 HTML/纯文本字符数、消息数、块数、表格单元格、嵌套深度、公式数量/长度、Mermaid 数量/长度、高亮代码体积、data 图片长度、搜索命中数等；超限时抛出 `InputLimitError`、降级为纯文本或回退源码，并记录诊断；异步渲染带序号防竞态 |
| 导出文件中的脚本注入 | 离线 HTML 不含 `<script>`、事件属性或外部资源；导出前 DOM 安全审计；Markdown/JSON 导出不输出可执行 HTML；JSON 导入再次经过规范化与 URL 过滤 |
| 本地数据与隐私 | 无账号、无后端、无分析/遥测/跟踪脚本；剪贴板内容默认仅存在内存；只有用户显式点击“保存到本地”才写入 `localStorage`，可逐条删除或全部清空；保存内容不含原始剪贴板 HTML；恢复时如实提示“原始剪贴板 HTML 未保存” |
| 第三方依赖 | 无远程 CDN 依赖；所有依赖在构建时打包；提供 `npm audit` 与依赖锁文件；发布前运行测试与构建检查 |

## 离线模式隐私声明

- 首次访问并完成 Service Worker 安装后，预缓存清单（当前构建约 324 项，约 7.1 MiB（7288.69 KiB））会缓存应用静态资源，包括 HTML/JS/CSS/图标/字体以及全部 Shiki 语言包与 Mermaid 渲染器 chunk；不缓存、不上传任何剪贴板内容。
- 预缓存完成后的离线状态下，应用可完成粘贴、解析、渲染（含 Mermaid 与全部内置语言高亮）、搜索、本地记录与导出。
- 应用文案会在 Service Worker 确认可用后更新为离线就绪状态；不会在未实际离线可用时宣称已支持离线。
- 点击外部链接或“加载图片”按钮会向第三方地址发起请求，属于用户主动行为，超出本站隐私边界；加载图片使用 `no-referrer`。

### 已知限制（如实说明）

- Shiki 语言包与 Mermaid 渲染器是独立的动态 chunk，但已列入 Workbox 预缓存清单；首次访问时若 Service Worker 尚未完成安装/预缓存就离线，这些 chunk 可能尚不可用。此时保留代码纯文本与 Mermaid 源码回退，不会丢失内容；待预缓存完成或联网加载一次后即可离线使用。
- 浏览器不支持 Service Worker 或预缓存被清理时，按需 chunk 需要联网加载；其余功能不受影响。
- 本地记录存储在 `localStorage`，未加密，受浏览器同源策略与设备访问控制保护。
- 站点托管在 GitHub Pages；GitHub 的服务器访问日志不由本应用控制。应用自身不发送任何会话内容。
- 打开离线 HTML 导出文件时，其中的外部链接仍可被用户点击跳转；CSP 阻止的是自动资源加载，而非用户导航。

## 安全验收用例（自动化）

- `tests/unit/sanitize.test.ts`：URL 协议、图片分类、附件分类、数学/高亮/Mermaid 净化。
- `tests/unit/detect.test.ts`：伪装/空内容/零宽字符检测。
- `tests/unit/adapters-html.test.ts` / `parse-roundtrip.test.ts`：危险链接移除、原始 SVG/脚本忽略、JSON 往返过滤。
- `tests/integration/security.test.ts`：恶意 HTML 夹具（XSS、危险链接、恶意 SVG、表单/iframe/object/embed、DOM Clobbering、KaTeX `\href`、追踪像素）、Mermaid XSS SVG、Markdown 原始 HTML 注入、超限输入、嵌套炸弹。
- `tests/integration/export-html.test.ts`：离线 HTML 无脚本/事件/表单/iframe，严格 CSP，无外部 `src`，KaTeX 条件内联。
- `tests/e2e/security.spec.ts`（Playwright）：真实浏览器中恶意输入无脚本执行、粘贴后无自动远程请求、导出文件离线打开无网络请求、CSP 生效。
