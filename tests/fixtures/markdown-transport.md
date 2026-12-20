# 混合 Markdown 样本

这是**加粗**、*斜体*、~~删除线~~、`inline_code`、<mark>高亮</mark>与<kbd>Ctrl</kbd>的中英混排版落。行内公式 $a^2 + b^2 = c^2$ 与 [安全链接](https://example.com "示例")。

[危险链接](javascript:alert(1)) 应被剥离协议，只保留文字。

> 引用中的**重点**内容。

## 任务与嵌套列表

- [x] 已完成事项
- [ ] 未完成事项
  - 子项 A
  - 子项 B

3. 第三项
4. 第四项

| 名称 | 值 | 说明 |
| :--- | :---: | ---: |
| alpha | 1 | 第一行 |
| beta | 2 | 第二行 |

---

```typescript
export function add(a: number, b: number): number {
  return a + b;
}
```

```mermaid
graph TD
  A[粘贴] --> B[解析]
  B --> C[导出]
```

```
plain code without language
```

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

![远程图](https://example.com/image.png "远程图标题")

![内嵌像素](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==)

附件：[notes.txt](sandbox:/mnt/data/notes.txt)

脚本载荷：<script>window.__mdPwned = true;</script><img src="x" onerror="window.__mdPwned = true">
