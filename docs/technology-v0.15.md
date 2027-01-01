# v0.15 技术选型

交付目标是能从静态站点启动、离线读取、审计导出文件，并能在 Node 中复用核心。下表记录接入代价的定性判断。未将候选工具安装进生产包，也没有把对它们的估计当作性能实测。本轮没有新增运行时依赖。v0.15.0 应用采用 MIT，第三方组件沿用各自许可。后续版本增加了可选压缩和实验性 EPUB，见[互操作指南](interoperability.md)。当前[授权范围](../LICENSING.md)区分应用与独立 SDK。

| 对象 | 决策与理由 | 成本与边界 |
|---|---|---|
| [Pandoc](https://github.com/jgm/pandoc) | 适合作为外部本地批处理，保留 Markdown 和 JSON 作为交换接口 | 独立程序的许可、运行时、滤镜和版本分发增加维护面。未嵌入 GPL 转换器，当前 DOCX 只写项目能验证的结构 |
| [Docling](https://github.com/docling-project/docling) | 适合扫描文档与复杂版面的独立解析 | MIT 项目，模型要另核许可。Python 运行时、权重体积和冷启动不适合纯浏览器粘贴路径，未集成 |
| [ProseMirror](https://prosemirror.net/docs/guide/) 与 [Lexical](https://lexical.dev/) | 借鉴结构化节点、选择与事务。沿用本地身份和修订历史，减少连续编辑的转换次数 | 两者均有 MIT 实现。更换编辑器涉及 IME、撤销、受保护区块与证据到节点的双向迁移。当前编辑依靠文本与消息表单 |
| [unified / remark / rehype](https://unifiedjs.com/explore/package/remark-rehype/) | 复用已有 MIT 解析器及 GFM、math 插件，映射受限 IR | 没有引入第二套 HTML 树或开启任意 HTML 透传。富表格、脚注和未知元素需显式映射或降级 |
| [Web Annotation](https://www.w3.org/TR/annotation-model/) | 借鉴目标与选择器分离，保存来源节点、文本位置和文档内 ID | 只取模型思想，未附带 JSON-LD 处理器。多处同文不等于唯一来源，也不宣称标准兼容 |
| [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) 和 [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) | 复用浏览器原生事务，元数据和内容哈希在同一事务提交。Web Crypto 在事务前计算摘要 | 单条修订写入新文档并复用已有资源，受配额限制。OPFS 需要跨存储提交、崩溃清理与回退，暂保留 IndexedDB 字节对象 |
| [ZIP](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT)、[BagIt](https://www.rfc-editor.org/info/rfc8493/) 和 [RO-Crate](https://www.researchobject.org/ro-crate/specification/1.3/metadata) | 使用 ZIP 的 STORE 子集，借鉴载荷清单、摘要与来源描述，允许标准工具离线解包 | 无解压器，限制路径和内存。体积较大，拒绝另行压缩的包。未声称符合 BagIt 或 RO-Crate |
| [JSON Schema](https://json-schema.org/specification) | 2020-12 描述 CEA 清单，核心另行验证文件集合、预算、路径和跨文件关系 | 读者可单独验证。未新增运行时编译器，Schema 与读取器需一起维护 |
| [OMML / MathML](https://learn.microsoft.com/en-us/office/math) | 复用已有 KaTeX 的 MathML 生成原生 Word 数学结构 | 仅转换支持的子集。未知运算结构保留 TeX，避免把无法验证的视觉效果写成错误数学语义 |
| [Vega-Lite](https://vega.github.io/vega-lite/docs/data.html) | 借鉴显式数据与图形映射分离。仅使用可见值或项目已校验的声明 | 未加载外部数据、完整图表运行时或任意表达式。减少包体与资源访问面，图形语法覆盖有限 |
| [Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) | 后台比较局部候选，结束任务时可取消。输入为受限数据 | 原生能力，无新库。DOM 操作留在主线程。长文档先渲染首屏，余下分批构建，编辑预览一次提交 |
| [EPUB 3.3](https://www.w3.org/TR/2023/REC-epub-33-20230525/) | 先交付 HTML、可拆分资源和 Markdown，便于查找及离线使用 | EPUB 还需 XHTML、可访问导航、打包校验与阅读器矩阵。当前没有完成这些验证，未发行 EPUB |
| [Playwright PDF](https://playwright.dev/docs/api/class-page#page-pdf) | 在固定 Chromium、字体和打印设置下复查分页、标签与提纲。交互端用浏览器原生打印 | 未捆绑额外排版器。浏览器、字体、打印驱动和元数据会变动，不能保证跨浏览器分页或逐字节复现。未提供 PDF 命令行格式 |

评估样本与实际延迟见[性能记录](performance-v0.15.0.json)。上述开源工具只作为工程参考，平台能力取决于输入能提供的证据，详见[工作台](workstation.md)。
