# chat-exportable

[English](./README.md) · [在线体验](https://styayur.github.io/chat-exportable/) · [下载](https://github.com/styayur/chat-exportable/releases)

复制一条 AI 回答或整段对话，在阅读页按 **Ctrl+V** 或 **⌘V** 粘贴。核对标题和公式后，可以导出 HTML 离线阅读，用 Word 继续编辑，保存 Markdown 或 JSON，也可以打印成 PDF。

解析和导出在浏览器里完成，无需登录、安装扩展或调用 AI 接口。关闭标签页后，已保存的对话仍可留在这个浏览器中。手动加载远程图片会访问图片所在的网站。升级前请先备份资料库。

打开“信息”导入文件或恢复草稿。在“更多 → 整理对话”中修正角色、拆分对话，在“导出 → 范围与附件”中选择章节和本地资源。[CEA](docs/cea.md) 适合打包归档，批量处理可用 [SDK 和 CLI](docs/sdk.md)。

[试读合成示例](tests/fixtures/empiria.md) · [发行说明](docs/releases/v0.20.3.md) · [迁移与限制](docs/interoperability.md) · [版本计划](ROADMAP.md)

## 功能概览

- **开始阅读**：在首页粘贴，或点击 **i** 导入本地文件。
- **结构保真**：标题、嵌套列表、任务列表、GitHub 风格的 Markdown 表格、HTML 表格的跨行和跨列单元格、引用、带语言与缩进的代码块、行内/块级公式、图片、链接和附件。
- **多来源适配**：ChatGPT 风格剪贴板 HTML、通用 HTML、Markdown、带明确角色标记的纯文本对话，以及 chat-exportable 对话 JSON 重新导入。
- **KaTeX 公式**：从 KaTeX/MathML 注解确定性提取 LaTeX 源码；缺少源码时只保留可见文本并给出诊断，**绝不虚构或反推公式源码**。
- **代码高亮**：Shiki 按需懒加载语言；未知语言或超大代码块自动降级为纯文本并保留完整内容。
- **Mermaid 图表**：渲染后进行安全净化；失败时保留 Mermaid 源码并给出诊断，不静默丢失。
- **对话阅读工具**：角色标签、目录、全文搜索与命中跳转、逐条消息折叠与复制、原文（纯文本/HTML）视图、诊断视图、解析结果（IR）查看。
- **本地记录**使用 IndexedDB，支持历史版本与可恢复删除。如需保留可用的原件，请先在“导出 → 范围与附件”中勾选保留敏感原件并点“应用”，再保存。重新打开记录后，在“原文”中核对该版本保存的内容。
- **导出**：
  - 自包含离线 `.html`：内嵌样式、KaTeX CSS 与字体、代码高亮、净化后的 Mermaid SVG；无脚本、严格 CSP、不发起任何自动网络请求。
  - 交互 HTML 仅运行内置的离线阅读器，用于支持的交互模型。
  - Markdown 适合编辑文字，[JSON 1–4](docs/formats.md) 适合重新导入。如需同时归档附件或原件，请选择 [CEA](docs/cea.md)。
  - Word、实验性 EPUB 3，以及包含 HTML、Markdown 和资源的 ZIP 包。
  - 浏览器打印 / 另存为 PDF：针对纸张优化分页、代码换行与表格横向滚动。
- **PWA**：基础外壳先就绪，Mermaid 和低频语言按需缓存。
- **界面**：中英双语、跟随系统深色模式、键盘与无障碍支持、桌面与移动端自适应。

## 快速开始

安装 Node.js 22.12 或更高版本，在仓库根目录依次执行 `npm ci` 和 `npm run dev`。打开终端显示的地址，通常是 `http://127.0.0.1:5173/chat-exportable/`。按 **Ctrl+C** 停止服务。

要预览生产构建，依次运行 `npm run build` 和 `npm run preview`。测试前请先停止预览，留出 Playwright 使用的 4173 端口。

```bash
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

Windows 还会测试 Microsoft Edge。详见[浏览器配置](CONTRIBUTING.md)。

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

1. 从 ChatGPT（或其他 AI 对话 / Markdown 内容）复制内容。根据来源不同，选区可能同时带有 HTML 和纯文本。
2. 打开站点，在非输入区域按 **Ctrl / ⌘ + V**。如果浏览器阻止读取剪贴板，打开“i → 使用 → 手动粘贴文本”，粘贴后点击“载入”。
3. 阅读渲染结果。右上角可打开目录、搜索（`Ctrl / ⌘ + F`）、导出、更多操作（`···`）以及 `i` 信息面板（使用说明、诊断、关于、语言、本地数据）。
4. 外部图片**不会自动加载**。点击占位符上的“加载图片”，或在“更多”中确认“加载本文全部外部图片”，都会访问图片所在的网站。
5. 打开“导出”选择格式。要生成 PDF，请在打印对话框中选择“另存为 PDF”。

### 键盘快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl / ⌘ + V` | 粘贴并解析剪贴板内容 |
| `Ctrl / ⌘ + F` | 打开文内搜索（`Enter` / `Shift+Enter` 切换命中项，`Esc` 关闭） |
| `Esc` | 关闭菜单、对话框或搜索 |
| `↑` / `↓` / `Home` / `End` | 在聚焦的菜单或标签页中切换 |
| `Tab` / `Shift+Tab` | 移动焦点；首部提供跳到主要内容的链接 |

## 版本沿革

| 版本 | 主题 | 主要内容 |
| --- | --- | --- |
| `v0.1.0` | Genesis | 全局粘贴捕获、格式识别、Markdown/HTML 流水线、KaTeX、语法高亮、Terics 风格界面、初版测试、CI、Pages |
| `v0.2.0` | Fidelity | ChatGPT 剪贴板适配器、KaTeX/MathML 确定性提取、列表/表格/代码保真、Mermaid、图片与附件处理、诊断、原文/IR 视图、安全加固 |
| `v0.3.0` | Dialogue | 多轮角色、目录、全文搜索、消息折叠/复制、本地记录、JSON 导入导出、可扩展适配器接口 |
| `v0.4.0` | Portability | 自包含离线 HTML、Markdown/JSON/PDF 导出、打印样式、PWA 离线、跨浏览器测试、性能基准、Release 校验与在线验收 |
| `v0.5.0` | [Veracity](docs/veracity.md) | 语义恢复、公式规范化、剪贴板检查器与分级离线缓存 |
| `v0.6.0` | [Reanimation（复动）](docs/reanimation.md) | 左栏目录、交互重建和离线回放。[合成示例](tests/fixtures/reanimation.md)展示滑块与读数 |
| `v0.7.0` | [Empiria（实证）](docs/empiria.md) | 工作副本、证据索引、统计与引用 |
| `v0.8.0` | [Universality（通用性）](docs/universality.md) | 稳定节点标识、事务、局部预览、SDK 与 CLI |
| `v0.9.0` | [Consonance（协同）](docs/consonance.md) | 嵌套布局、组件编辑与[本地答题示例](tests/fixtures/consonance.html) |
| `v0.9.1` | [Fidelity](docs/cfb-v6.md) | 视觉结构、数值控件、推测标记与绑定编辑 |
| `v0.10.0` | [Convergence](docs/convergence.md) | 原文摘要、可逆恢复和移动端全宽阅读 |
| `v0.10.1` | [Fidelity Stable](docs/fidelity.md) | 来源分组、Word 导出与[阅读保真基准](docs/rfb-v1.md) |
| `v0.15.0` | [Workstation Stable](docs/workstation.md) | 本地资料库、修订、备份与 CEA 档案 |
| `v0.20.0` | [Interoperability Stable](docs/interoperability.md) | 分页阅读、节点编辑与档案迁移 |
| `v0.20.1`–`v0.20.3` | 维护更新 | 对应源码与许可入口、复制失败提示、原件保存说明 |

查看[变更记录](CHANGELOG.md)和[各版本发行说明](docs/releases)。历次对话保真基准见 [CFB v2](docs/cfb-v2.md)、[v3](docs/cfb-v3.md)、[v4](docs/cfb-v4.md)、[v5](docs/cfb-v5.md)、[v6](docs/cfb-v6.md)、[v7](docs/cfb-v7.md)。

## 安全与隐私

所有粘贴内容均视为不可信输入。解析与渲染阶段会移除脚本、框架、对象、表单、危险属性与 `javascript:`/`data:`/`vbscript:` 链接；忽略原始 SVG，仅从白名单图元重建静态图形，Mermaid 输出另行净化；规避 DOM Clobbering 命名污染；从不执行粘贴内容中的 JavaScript；默认阻止远程资源加载；设置输入与渲染上限；导出前校验 DOM 树，拒绝任何不安全节点。归档 HTML 导出不包含脚本，并带有 `default-src 'none'` 的 CSP。

完整威胁模型与隐私声明见 [SECURITY.md](./SECURITY.md) 与 [docs/security-privacy.md](./docs/security-privacy.md)。

## 已知限制

- **测试夹具均为合成样本**。本仓库不包含从真实 ChatGPT 会话捕获的剪贴板样本；`tests/fixtures/manifest.json` 明确标注所有夹具 `provenance: "synthetic"`、`capturedAt: null`，它们是依据公开可见的导出/复制 DOM 特征人工构造的。真实剪贴板结构可能随 ChatGPT 界面更新而变化。
- 缺失的公式源码、附件内容或远程资源会以显式回退或名称保留，不会被虚构。
- ChatGPT 沙箱/本地文件链接（`sandbox:`、`file:`）离开原平台后无法解析，只保留附件名称并明确标注不可用。
- 归档 HTML 将远程图片替换为占位符。Markdown 可能保留图片地址，其他阅读器可能自动加载。Markdown 也无法保留所有布局和交互状态。
- Mermaid 渲染受内置 Mermaid 版本语法支持限制；不支持的语法保留源码并给出诊断。
- 语法高亮覆盖一组精选语言；其余语言按带语言标签的纯文本渲染。
- 打印为 PDF 依赖浏览器打印对话框，不提供服务端 PDF 生成。

## 开发与测试

见 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [docs/testing.md](./docs/testing.md)。架构、数据格式与设计说明见 [docs/architecture.md](./docs/architecture.md)、[docs/formats.md](./docs/formats.md)、[docs/design.md](./docs/design.md)。实测性能数据见 [docs/benchmarks.md](./docs/benchmarks.md)，真实界面截图与设计说明见 [docs/screenshots/README.md](./docs/screenshots/README.md)。

## 许可证

[AGPL-3.0-only](./LICENSE) · [SDK / CEA — MIT](./LICENSING.md)
