# Reading and export · 阅读与导出

本文说明 v0.10.1 的阅读与导出。新版的 Word 公式支持、归档和 EPUB 限制见[互操作指南](interoperability.md)。

These format limits describe v0.10.1. Later releases added [native Word math for a subset of formulas](workstation.md) and [experimental EPUB](interoperability.md).

粘贴后，直接阅读正文。打开右上角「信息 → 诊断 → 引用详情」核对各组的显示文字、消息和块位置、有效链接数与来源总数。0/3 表示有三个来源位置，未收到可核对的链接。链接存在只说明输入中有这个地址。应用不会打开它验证内容。来源域名、标题、图标请求里的地址都不能替代文章链接。需要留档时，复制诊断 JSON，或导出完整会话 JSON。详情和报告可能包含私人标题和地址，分享前检查。

Open **Info → Diagnostics → Source details** to inspect source labels, group positions and link counts. The numerator counts distinct accepted destinations in the group. A label with +N identifies one source and N more. A bare label or a lone source icon records a single source position. A displayed link has not been verified against the site. An incomplete sequence of adjacent links is left separate unless the group is explicit. A repeated label can occur in multiple messages. These counts describe source positions, not unique publications. Keep diagnostics local if labels or URLs are sensitive.

## Evidence and migration

- Detection and sanitization precede extraction. The optional sampler still reads selected, visible controls only. It does not crawl pages. Original input stays local. Raw shows the captured strings for this session. Save the original separately.
- Messages own blocks in source order. The same layout IR represents nested cards, rows, columns, grid items, labelled fields, captions, status text and explicit connectors. Native headings, lists, tables, details, safe geometry and controls stay inside the nearest supported parent. Styling can suggest grouping. A direction or a visual row alone supplies no dependency.
- A repeated image link between headings, followed by two to five short text fields, can support a figure group. Matching heading levels and field counts must recur in the message. The text, image target and order remain unchanged. The rule does not infer a graph, fetch the image or guess a caption from the page title. Unfamiliar component containers keep visible children in a partial group. A source with no boundaries may remain linear.
- The JSON envelope remains 1–4. The SDK recomputes analysis after import. Source positions use the message ID and zero-based depth-first block index. For inline sources the position belongs to the enclosing paragraph or heading. Old readers can read inline citations as emphasis. Old missing reasons, interaction losses and layout notes remain metadata. Generated archive notes have structural markers. An unmarked warning in old plain text is indistinguishable from author prose and stays verbatim.
- The user and assistant roles come from the message. An attachment is an inline node with an availability flag. Reference blocks and explicit inline citations carry original labels and links. Structural rules record source and level. Diagnostics describe tool decisions. No automatic download, external font or new service is involved.

## Format choices

| Format | Preserved reading content | Limits |
| --- | --- | --- |
| HTML | Nested groups, headings, links, values and disclosures | Archive uses inline CSS and no scripts. Interactive export uses the nonce-bound reader. |
| Print / PDF | Visible static layout, source labels and links | Expand optional details before printing the app. Pagination depends on the browser. |
| Markdown | Lists, block quotes, headings, explicit arrows, tables and image targets | Native Markdown cannot recreate grid widths, merged cells or interaction. A third-party viewer may load Markdown images. |
| Word | Headings, numbered and bulleted lists, nested indentation, table cells, links and values | Local DOCX, with TeX and diagrams as text when available. No remote images, scripts or live controls. Vertical cell spans and exact column geometry may flatten. |
| JSON / SDK | Messages, identity, diagnostic codes, recovery evidence and link accounting | Derived analysis is recomputed. Raw clipboard data and unsaved changes are not an archive. |

新诊断包括 component-unknown 和 figure-grouped。reference-partial、chart-partial、figure-partial 等仍可在信息面板和 JSON 中查阅。可核对的来源数量以组为单位。同一来源重复出现会重复计入。纯文字中已经混入且没有结构标记的历史说明，无法与作者原话可靠区分，按原文保留。

[SDK](sdk.md) · [RFB v1](rfb-v1.md) · [Earlier migrations](convergence.md)
