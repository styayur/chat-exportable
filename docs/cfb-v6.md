# CFB v6 · Real-world Fidelity

[合成观测记录](cfb-v6.json) · [版本说明](releases/v0.9.1.md) · [历史 v5](cfb-v5.md)

## 证据分层

| 来源 | 对照 | 结果 | 边界 |
| --- | --- | --- | --- |
| 用户提供的两张对照图 | 原页面与历史显示差异 | 已核对 | 单个状态，无事件记录 |
| 授权保存的两个 HTML 文件 | 在独立离线 DOM 中确定两张目标卡，再分别检查整页导入和目标片段 | 两张目标卡、两组网格、一条分段比例条、三个数值控件全部检出 | 只统计报告指向的目标，不推算其他页面或同页其他组件 |
| 同批两份 TXT | 标签、数值与 HTML 的差异 | PARTIAL | 文本缺少控件和视觉关系。具体系统剪贴板 MIME 未留存，BLOCKED |
| 私有片段 CFB v6 | 按观察记录比对，检查 JSON 和断网导出 | 39/39 项断言通过 | 两个滑块原步长缺失，原始行为等价性 PARTIAL。试算变化只验证建议模型 |
| 公开合成 | 印刷用纸公式和包裹估算，独立运行 | 44/44 项断言通过 | 开发者手写样本，不代表平台检出率 |

私人数据与截图留在仓库外。真实输入由授权保存的 HTML 提供。没有加载原页面脚本，也未读取账户或私有 API。第二个公开样本为开发期间编写的额外合成对照，没有外部盲测资格。公开示例沿用 v0.9.1 时的 MIT 许可。新版应用和示例的许可范围见[授权说明](../LICENSING.md)。

## 复核方法

先执行 `npm run build:sdk`。运行 `npm run cfb:v6` 只处理公开合成数据。另用 `npm run cfb:v6 -- --private <仓库外的清单路径>` 独立执行授权片段。两种模式都用 SDK 校验 JSON、运行归档审计、通过离线 Chromium 操作导出的独立文档。额外的 Playwright 套件检查真实文件协议、键盘、无障碍和四种浏览器。窄屏 320、390，中屏 768，宽屏 1024、1440。

私有清单是非空数组。每项使用 path 指向独立脱敏或获授权的 HTML 组件片段，provenance 取 saved-dom 或 clipboard-html，consent 为 true，capturedAt 为 ISO 日期。expected 的字段见 [合成示例](../tests/cfb/held-out-v6.json)。申请复核前先独立标注原始组件数、顺序、颜色、控件参数和读数，保留整页哈希、截取范围和脱敏记录。私有报告只输出检查项与布尔值。切勿将清单、日志、真实文档或截图放入 PR 和 CI。分母为标注的组件数，数量、顺序和参数分开核对。每项断言不等于一个样本，不合并两套通过率。

## 导入与修复

以下步骤记录 v0.9.1。自 v0.10.0 起，单个快照默认只保留静态读数。要试算乘积，请在“关于”中明确启用下一次导入的试算选项，详见[核验与迁移](convergence.md)。

优先使用本地文件入口打开授权 HTML。普通复制若只得到文字，可在授权页面选择组件内的文字，使用 [可选扩展](../capture/README.md) 的可见布局模式并检查预览。若需要离线继续编辑，保存 JSON。普通 HTML 归档和 PDF 是快照，交互 HTML 只加载带 nonce 的本项目阅读器。

编辑 → 编辑组件 → 参数绑定。每行按类型、变量、下界、上界、步长、初值和可选单位排列。数字框开放边界写 *。控件声明中的 unknown 表示步长未记录，本地允许连续调整。确认真实步长后可替换为正数。表达式的单位用方括号，check 校验初始读数。校验失败保留上一有效修订。

~~~ce-model
number batches 1 500 1 12
range count 2 20 2 6
range weight 0.5 5 0.5 1.5 kg
copies=batches*count
mass=copies*weight [kg]
check mass=108
~~~

## 识别与边界

- 保存网页的消息边界优先于深层页面外壳。按正文提取当前可见消息，过滤带隐藏标记的树。静态源无法确认遮挡、虚拟化缺失内容或全部 CSS 可见性。
- 支持原生 progress、meter、ARIA 进度值、纯色空子块的百分比宽度及有限语义色。最多 16 段，合计不超过 100%。色彩映射为主题调色板。纯文本百分比不会触发颜色或条形推断。
- 模型遵循 [Reanimation](reanimation.md) 的解释器预算。仅在同一作用域内检查变量、公式、约束和初值。没有显式公式时，最多检查六个正值输入、一个含二到六项的指标网格。逐项要求唯一的乘积因子组合、逐级包含且最终覆盖全部输入。支持同一单位和十进制字节换算。歧义、冲突或不支持的单位保留原读数。单点吻合无法证明函数唯一，推测试算始终标 I1，可查看声明，手动修订后明确标明用户来源。
- 新字段按需使用 schema 4。布局允许 segments、tone、spread。数值输入允许 label、开放数字边界 null、步长 any 或滑块 unknown，输出支持单位、标签和显示小数位。hypothesis 为 true 时保留推测标记。新版读取历史 1–4，旧阅读器可能拒绝新增字段。SDK 使用 repairBinding 事务传入 declaration，绑定修订可撤销。
- 新诊断包括 chatgpt-response、visual-bar、visual-partial、step-unknown、numeric-incomplete、binding-hypothesis、binding-edited。原有 interaction-incomplete、interaction-rejected、interaction-conflict 仍用于缺证和冲突。
