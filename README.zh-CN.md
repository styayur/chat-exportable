# chat-exportable

[English](./README.md) · [在线体验](https://styayur.github.io/chat-exportable/) · [下载](https://github.com/styayur/chat-exportable/releases)

复制一条 AI 回答或整段对话，在阅读页按 **Ctrl+V** 或 **⌘V** 粘贴。核对标题和公式后，可以导出 HTML 离线阅读，用 Word 继续编辑，保存 Markdown 或 JSON，也可以打印成 PDF。

解析和导出在浏览器里完成，无需登录、安装扩展或调用 AI 接口。关闭标签页后，已保存的对话仍可留在这个浏览器中。手动加载远程图片会访问图片所在的网站。升级前请先备份资料库。

打开“信息”导入文件或恢复草稿。在“更多 → 整理对话”中修正角色、拆分对话，在“导出 → 范围与附件”中选择章节和本地资源。[CEA](docs/cea.md) 适合打包归档，批量处理可用 [SDK 和 CLI](docs/sdk.md)。

[试读合成示例](tests/fixtures/empiria.md) · [发行说明](docs/releases/v0.20.1.md) · [迁移与限制](docs/interoperability.md) · [版本计划](ROADMAP.md)

## 功能概览

- **以粘贴为入口的阅读体验**：首屏只保留品牌、粘贴入口和信息按钮；粘贴后进入安静的长文阅读布局。
- **结构保真**：标题、嵌套列表、任务列表、GFM 表格（含 HTML 中的 `colspan`/`rowspan`）、引用、带语言与缩进的代码块、行内/块级公式、图片、链接和附件。
- **多来源适配**：ChatGPT 风格剪贴板 HTML、通用 HTML、Markdown、带明确角色标记的纯文本对话，以及 chat-exportable 对话 JSON 重新导入。
- **KaTeX 公式**：从 KaTeX/MathML 注解确定性提取 LaTeX 源码；缺少源码时只保留可见文本并给出诊断，**绝不虚构或反推公式源码**。
- **代码高亮**：Shiki 按需懒加载语言；未知语言或超大代码块自动降级为纯文本并保留完整内容。
- **Mermaid 图表**：渲染后进行安全净化；失败时保留 Mermaid 源码并给出诊断，不静默丢失。
- **对话阅读工具**：角色标签、目录、全文搜索与命中跳转、逐条消息折叠与复制、原文（纯文本/HTML）视图、诊断视图、解析结果（IR）查看。
- **本地记录**使用 IndexedDB，支持历史版本与可恢复删除。敏感原件需主动勾选。
- **导出**：
  - 自包含离线 `.html`：内嵌样式、KaTeX CSS 与字体、代码高亮、净化后的 Mermaid SVG；无脚本、严格 CSP、不发起任何自动网络请求。
  - 标准 `.md` 与 `.json`（可往返导入）。
  - 浏览器打印 / 另存为 PDF：针对纸张优化分页、代码换行与表格横向滚动。
- **PWA**：基础外壳先就绪，Mermaid 和低频语言按需缓存。
- **界面**：中英双语、跟随系统深色模式、键盘与无障碍支持、桌面与移动端自适应。

## 快速开始

环境要求：Node.js ≥ 22.12（本地在 Node 26 验证，CI 使用 Node 22）。

```bash
npm ci
npm run dev        # 开发服务器 http://127.0.0.1:5173/chat-exportable/
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 预览生产构建 http://127.0.0.1:4173/chat-exportable/
npm test           # Vitest 单元与集成测试（jsdom）
npm run test:e2e   # Playwright 端到端测试（针对生产构建）
```

其他脚本：

| 脚本 | 用途 |
| --- | --- |
| `npm run check` | 仅执行 TypeScript 类型检查 |
| `npm run bench` | Node/jsdom 解析与渲染基准（10 KB / 100 KB / 1 MB） |
| `npm run bench:browser` | 真实浏览器生产预览基准 |
| `npm run screenshots` | 抓取桌面/移动/深色截图到 `docs/screenshots/` |
| `npm run verify:release` | 重新下载公开 Release 资产并校验完整性与内容 |
| `npm run accept:online` | 对 GitHub Pages 生产部署做在线验收 |
| `npm run audit` | `npm audit --audit-level=high` |

## 使用方式

1. 从 ChatGPT（或其他 AI 对话 / Markdown 内容）复制内容。复制渲染后的选区会同时带有剪贴板 HTML 与纯文本；复制 Markdown 代码块则得到纯文本。
2. 打开站点，在非输入区域按 **Ctrl / ⌘ + V**。如果浏览器阻止读取剪贴板，可点击“从剪贴板粘贴”或使用手动粘贴面板（`Ctrl / ⌘ + Enter` 载入）。
3. 阅读渲染结果。右上角可打开目录、搜索（`Ctrl / ⌘ + F`）、导出、更多操作（`···`）以及 `i` 信息面板（使用说明、诊断、关于、语言、本地数据）。
4. 外部图片**不会自动加载**，显示占位说明；只有你主动点击“加载图片”才会发起请求。
5. 通过“导出”选择：自包含 HTML、Markdown、JSON、浏览器打印为 PDF。

### 键盘快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl / ⌘ + V` | 粘贴并解析剪贴板内容 |
| `Ctrl / ⌘ + F` | 打开文内搜索（`Enter` / `Shift+Enter` 切换命中项，`Esc` 关闭） |
| `Esc` | 关闭菜单、对话框或搜索 |
| `↑` / `↓` / `Home` / `End` | 在聚焦的菜单或标签页中切换 |
| `Tab` / `Shift+Tab` | 移动焦点；首部提供跳到主要内容的链接 |

## 版本路线

| 版本 | 主题 | 主要内容 |
| --- | --- | --- |
| `v0.1.0` | Genesis | 全局粘贴捕获、格式识别、Markdown/HTML 流水线、KaTeX、语法高亮、Terics 风格界面、初版测试、CI、Pages |
| `v0.2.0` | Fidelity | ChatGPT 剪贴板适配器、KaTeX/MathML 确定性提取、列表/表格/代码保真、Mermaid、图片与附件处理、诊断、原文/IR 视图、安全加固 |
| `v0.3.0` | Dialogue | 多轮角色、目录、全文搜索、消息折叠/复制、本地记录、JSON 导入导出、可扩展适配器接口 |
| `v0.4.0` | Portability | 自包含离线 HTML、Markdown/JSON/PDF 导出、打印样式、PWA 离线、跨浏览器测试、性能基准、Release 校验与在线验收 |
| `v0.7.0` | Empiria | 工作副本、证据索引、统计与引用、CFB v3 |
| `v0.9.1` | Fidelity | 视觉结构、数值控件、推测标记、绑定编辑和 CFB v6 |
| `v0.9.0` | Consonance | 嵌套布局、本地答题、组件编辑与 CFB v5 |
| `v0.8.0` | Universality | 稳定节点、事务、局部预览、SDK、CLI 与 CFB v4 |
| `v0.6.0` | Reanimation | 左栏目录、交互重建、离线回放、CFB v2 |
| `v0.5.0` | Veracity | 语义恢复、公式规范化、检查器、分级离线和 CFB v1 |

详见 [CHANGELOG.md](./CHANGELOG.md) 与 [docs/releases](./docs/releases)。

### v0.20.0 — Interoperability Stable

[发行说明](docs/releases/v0.20.0.md) · [技术调研](docs/interoperability.md)

粘贴即可阅读。信息面板提供导入、恢复草稿和资料库备份。“更多 → 整理对话”可修正角色和拆分对话。“导出 → 范围与附件”可指定章节和本地资源。长期保存请用 [CEA](docs/cea.md)，外部程序集成参见 [SDK 和 CLI](docs/sdk.md)。采用 ZeroVer，长期保持 0.x.y。详见[迁移、验收及限制](docs/interoperability.md)。

### v0.10.1 — Fidelity Stable

[发行说明](docs/releases/v0.10.1.md) · [阅读与导出](docs/fidelity.md) · [阅读保真基准](docs/rfb-v1.md)

保留卡片、行列与来源标识。缺失链接和恢复证据可在“信息 → 诊断”中查看。导出菜单、SDK 与命令行可生成 Word 文档。继续编辑请另存 JSON。

### v0.10.0 — Convergence

[正式发行说明](docs/releases/v0.10.0.md) · [帮助与迁移](docs/convergence.md) · [冻结合成测试](docs/cfb-v7.md)

“原文”显示本次捕获的 SHA-256。“信息 → 诊断”可定位、比较和撤销恢复。移动端默认使用全宽工作区。没有原始函数或连线证据时保留未知，单次主动试算标为 I1。请另存原始文件。

### v0.9.1 · Fidelity

用本地文件入口导入有权限保存的 HTML，恢复卡片、网格、颜色、比例条与数值控件。在“编辑组件”里修复绑定。只有单点证据的乘积试算保留推测标识。详见 [CFB v6 和修复方法](docs/cfb-v6.md) 与 [发行说明](docs/releases/v0.9.1.md)。

### v0.9.0 · Consonance（协同）

用本地文件入口打开[合成架构图与测验](tests/fixtures/consonance.html)。可以选答、在本地记录、重置，或在**编辑 → 编辑组件**中修改卡片文字、方向、分组和题目。只有手动指定答案及解析后才会为对应题目评分。继续编辑请保存 JSON，离线答题请选择交互 HTML。

[格式和边界](docs/consonance.md) · [CFB v5](docs/cfb-v5.md) · [发行说明](docs/releases/v0.9.0.md)

### v0.8.0 · Universality（通用性）

长文默认分段输入，可切换为“编辑全文”。分段只影响输入框，预览和导出始终包含整篇文档。普通标题和段落可局部更新。遇到公式、引用、列表等跨区块结构会回到完整解析。编辑富内容时保留区块编号，若出现冲突，请用“原文”核对。JSON 保留节点身份与交互状态。

[架构、迁移与已知限制](docs/universality.md) · [SDK 和批量转换](docs/sdk.md) · [CFB v4](docs/cfb-v4.md) · [发行说明](docs/releases/v0.8.0.md)

### v0.7.0 · Empiria

用“打开文件”导入[合成练习文档](tests/fixtures/empiria.md)。进入“编辑”后，桌面可双栏预览，手机切到“阅读”查看结果。“原文”保留本次导入的采集快照。光标放在一行上，点“修订”可改标题、指标、链接或插入明确参数。导出使用当前有效副本，只有主动保存才写入本地会话。

JSON 包含数值、引用和章节分析，检查器可查看来源节点与匹配候选。缺失链接会标注。[用法与边界](docs/empiria.md) · [发行说明](docs/releases/v0.7.0.md)

### v0.6.0 · Reanimation（复动）

有标题的文档在桌面默认展开左侧目录，手机上点击「目录」打开抽屉。用本地文件入口打开[合成示例](tests/fixtures/reanimation.md)，拖动滑块查看三条边长和体积。已识别的模型可导出为交互 HTML。文件仅运行随项目提供的离线阅读器。默认归档 HTML 保持无脚本。JSON v3 保留交互，兼容读取旧文档。

仅重建有明确公式、参数范围、步长与初值的受支持模型，离散回放限于已记录状态。未验证真实 ChatGPT 交互组件。[输入格式、恢复规则和迁移](docs/reanimation.md) · [测试与性能](docs/cfb-v2.md)

### Veracity

粘贴后，评分、显式对比、论文链接、层级和时间线按原文证据组合。打开 **ⓘ → 诊断 → 剪贴板检查器**，查看格式、原始文本、恢复路径和缺失项。原始样本仅在确认后下载。使用页可手动粘贴或打开本地文件，关于页可关闭自动组合、选择清理跟踪参数并下载完整离线资源。

图表有明确数据时才绘制。刻度、未配对的标签和无法操作的控件保留为有说明的静态内容。详见[恢复规则和测试边界](docs/veracity.md)。

## 安全与隐私

所有粘贴内容均视为不可信输入。解析与渲染阶段会移除脚本、框架、对象、表单、危险属性与 `javascript:`/`data:`/`vbscript:` 链接；忽略原始 SVG，仅从白名单图元重建静态图形，Mermaid 输出另行净化；规避 DOM Clobbering 命名污染；从不执行粘贴内容中的 JavaScript；默认阻止远程资源加载；设置输入与渲染上限；导出前校验 DOM 树，拒绝任何不安全节点。归档 HTML 导出不包含脚本，并带有 `default-src 'none'` 的 CSP。

完整威胁模型与隐私声明见 [SECURITY.md](./SECURITY.md) 与 [docs/security-privacy.md](./docs/security-privacy.md)。

## 已知限制

- **测试夹具均为合成样本**。本仓库不包含从真实 ChatGPT 会话捕获的剪贴板样本；`tests/fixtures/manifest.json` 明确标注所有夹具 `provenance: "synthetic"`、`capturedAt: null`，它们是依据公开可见的导出/复制 DOM 特征人工构造的。真实剪贴板结构可能随 ChatGPT 界面更新而变化。
- 缺失的公式源码、附件内容或远程资源会以显式回退或名称保留，不会被虚构。
- ChatGPT 沙箱/本地文件链接（`sandbox:`、`file:`）离开原平台后无法解析，只保留附件名称并明确标注不可用。
- 导出文件不嵌入远程图片/字体，仅嵌入栅格 `data:` 图片；远程图片以占位说明呈现，应用中仅在用户主动点击后加载。
- Mermaid 渲染受内置 Mermaid 版本语法支持限制；不支持的语法保留源码并给出诊断。
- 语法高亮覆盖一组精选语言；其余语言按带语言标签的纯文本渲染。
- 打印为 PDF 依赖浏览器打印对话框，不提供服务端 PDF 生成。

## 开发与测试

见 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [docs/testing.md](./docs/testing.md)。架构、数据格式与设计说明见 [docs/architecture.md](./docs/architecture.md)、[docs/formats.md](./docs/formats.md)、[docs/design.md](./docs/design.md)。实测性能数据见 [docs/benchmarks.md](./docs/benchmarks.md)，真实界面截图与设计说明见 [docs/screenshots/README.md](./docs/screenshots/README.md)。

## 许可证

[AGPL-3.0-only](./LICENSE) · [SDK / CEA — MIT](./LICENSING.md)
