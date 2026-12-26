import { sourceLabel, metricLine, metricHeading, parseQuantity } from "./numeric";
import { sanitizeHref } from "./sanitize";
import type { Block, SemanticBlock, TableBlock } from "./types";
import type { DiagnosticsCollector } from "./diagnostics";
import { inlineToPlainText } from "./ir";

type Kind = SemanticBlock["kind"];
export function group(
  kind: Kind,
  blocks: Block[],
  rule: string,
  source: string,
  missing?: string,
  exact = false,
): SemanticBlock {
  return {
    type: "semantic",
    kind,
    blocks,
    rule: rule + "@1",
    source,
    level: missing ? "partial" : exact ? "exact" : "reconstructed",
    ...(missing ? { missing } : {}),
  };
}

export function chartRows(table: TableBlock) {
  const n = table.rows[0]?.cells.length;
  if (
    !n ||
    n < 2 ||
    n > 9 ||
    table.rows.length < 2 ||
    table.rows.length > 101 ||
    !table.rows[0].cells.every((c) => c.header) ||
    table.rows.some(
      (r) =>
        r.cells.length !== n ||
        r.cells.some(
          (c) =>
            c.colspan || c.rowspan || c.blocks.length !== 1 || c.blocks[0].type !== "paragraph",
        ),
    )
  )
    return;
  const rows = table.rows.map((r) =>
    r.cells.map((c) => {
      const b = c.blocks[0];
      if (
        b.type !== "paragraph" ||
        b.children.some((child) => child.type === "image" || child.type === "attachment")
      )
        return "";
      return inlineToPlainText(b.children).trim();
    }),
  );
  if (
    rows[0].some((v) => !v) ||
    new Set(rows[0].slice(1)).size !== n - 1 ||
    rows
      .slice(1)
      .some(
        ([name, ...values]) => !name || values.some((v) => !/^\d{1,12}(?:\.\d{1,12})?$/.test(v)),
      )
  )
    return;
  return rows;
}

const arrow = /^-?\d+(?:\.\d+)?%?\s*(?:→|->)\s*-?\d+(?:\.\d+)?%?$/;
const version = /^v\d+\.\d+(?:\.\d+)?(?:\b|[–—])/i;
const axis = /^(?:\d+\s*(?:ms|万|秒|%|MB|GB)\s*){3}|^0(?:\d+万){3}/i;
const favicon = /^https?:\/\/(?:www\.)?google\.com\/s2\/favicons(?:\?|$)/i;
const doi = /^https?:\/\/(?:dx\.)?doi\.org\/10\./i;
const value = (b?: Block) =>
  b && (b.type === "paragraph" || b.type === "heading") ? inlineToPlainText(b.children).trim() : "";
function single(b?: Block) {
  return b?.type === "paragraph" && b.children.length === 1 ? b.children[0] : undefined;
}
function href(b?: Block) {
  const a = single(b);
  return a?.type === "link" ? a.href : a?.type === "image" ? a.src : "";
}
const paragraph = (b: Block): Block =>
  b.type === "heading" ? { type: "paragraph", children: b.children } : b;

export function recover(input: Block[], diagnostics: DiagnosticsCollector): Block[] {
  const out: Block[] = [];
  let images = 0;
  const texts = input.map(value);
  const quantities = new Map<number, ReturnType<typeof parseQuantity>>();
  const quantity = (i: number) => {
    if (!quantities.has(i)) quantities.set(i, parseQuantity(texts[i]));
    return quantities.get(i);
  };
  const label = (i: number) =>
    input[i]?.type === "paragraph" &&
    texts[i].length > 0 &&
    texts[i].length <= 44 &&
    !/[。！？!?：:]$/.test(texts[i]) &&
    !quantity(i) &&
    !href(input[i]);
  const score = (i: number) => input[i]?.type === "heading" && metricHeading(texts[i]);
  const icon = (i: number) =>
    favicon.test(href(input[i])) && /^(?:image|favicon|图标)?$/i.test(texts[i]);
  for (let i = 0; i < input.length; i++) {
    const b = input[i],
      text = texts[i],
      node = single(b);
    function take(
      kind: Kind,
      end: number,
      rule: string,
      missing?: string,
      blocks = input.slice(i, end),
    ) {
      if (missing) diagnostics.warn(kind + "-partial", missing);
      out.push(group(kind, blocks, rule, "blocks " + (i + 1) + "–" + end, missing));
      i = end - 1;
    }
    if (
      node?.type === "strong" &&
      input[i + 1]?.type === "paragraph" &&
      single(input[i + 2])?.type === "link" &&
      /^https?:\/\/github\.com\/[^/]+\/[^/]+\/blob\/.+\.(png|jpe?g|gif|webp)(?:[?#]|$)/i.test(
        href(input[i + 2]),
      ) &&
      /截图|screenshot|图像|image/i.test(texts[i + 2])
    ) {
      take("figure", i + 3, "caption-viewer", "仅保留图像链接，未嵌入远程资源。");
      continue;
    }
    if (!text && !icon(i)) {
      out.push(b);
      continue;
    }
    if (axis.test(text)) {
      take("chart", i + 1, "axis-labels", "只有刻度或标签，缺少可核对的数据点。");
      continue;
    }
    if (
      label(i) &&
      /^\d+$/.test(texts[i + 1]) &&
      /^\d+$/.test(texts[i + 2]) &&
      label(i + 3) &&
      /^\d+$/.test(texts[i + 4]) &&
      /^\d+$/.test(texts[i + 5]) &&
      label(i + 6) &&
      label(i + 7)
    ) {
      take("chart", i + 8, "unbound-series", "数值与图例的对应关系不明，按原顺序保留。");
      continue;
    }
    if (text.length <= 4096 && (/[：:%％]/.test(text) || /^(?:假设|Assum)/i.test(text))) {
      const rows = (v: string) =>
        v
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
      const initial = rows(text);
      const context = /^(?:假设|Assum)/i.test(initial[0]);
      const valid = (line: string) =>
        !!metricLine(line) || /^(?:注[：:]|各指标|不宜直接加总|Note:)/i.test(line);
      if (initial.slice(Number(context)).every(valid)) {
        let end = i + 1;
        let count = initial.filter(metricLine).length;
        while (
          end < input.length &&
          end - i < 64 &&
          texts[end] &&
          texts[end].length <= 4096 &&
          rows(texts[end]).every(valid)
        ) {
          count += rows(texts[end]).filter(metricLine).length;
          end++;
        }
        if (count >= 2 || (count === 1 && (b.type === "heading" || !context))) {
          take("grid", end, "metric-lines", undefined, input.slice(i, end).map(paragraph));
          continue;
        }
      }
    }
    if (
      b.type === "paragraph" &&
      sourceLabel(text) &&
      (node?.type === "link" || node?.type === "text" || node?.type === "strong")
    ) {
      const extra = Number(/\+\s*(\d+)$/.exec(text)?.[1] ?? 0);
      const adjacent = single(input[i + 1]);
      const url = adjacent?.type === "text" ? sanitizeHref(adjacent.value) : null;
      if (!extra && !href(b) && url && /^https?:/.test(url) && adjacent) {
        take("reference", i + 2, "source-url", undefined, [
          b,
          { type: "paragraph", children: [{ type: "link", href: url, children: [adjacent] }] },
        ]);
        continue;
      }
      let end = i + 1;
      const urls = new Set(href(b) ? [href(b)] : []);
      while (
        extra &&
        urls.size <= extra &&
        end < i + 33 &&
        single(input[end])?.type === "link" &&
        /^https?:/.test(href(input[end]))
      ) {
        urls.add(href(input[end++]));
      }
      const complete = extra > 0 && urls.size === extra + 1;
      take(
        "reference",
        complete ? end : i + 1,
        complete ? "source-list" : "source-label",
        complete || (!extra && href(b)) ? undefined : "Incomplete source links",
      );
      continue;
    }
    if (arrow.test(texts[i + 1]) && label(i)) {
      let end = i + 2;
      while (label(end) && arrow.test(texts[end + 1])) end += 2;
      take("comparison", end, "label-arrow");
      continue;
    }
    const numericCard = (n: number) =>
      input[n]?.type === "heading" &&
      /^\d{1,12}(?:\.\d+)?$/.test(texts[n]) &&
      !/^\d{4}$/.test(texts[n]) &&
      (metricHeading(texts[n + 2]) ||
        metricHeading(texts[n - 2]) ||
        /总数|数量|得分|目标|计数|评分|score|count|\/\s*(?:[kcmnµ]?m|ms|Hz|kg|GB|s|°C)$/i.test(
          texts[n - 1],
        ));
    const observation = (n: number) =>
      score(n) ||
      numericCard(n) ||
      (input[n]?.type === "paragraph" && !!quantity(n) && !/^\d{4}$/.test(texts[n]));
    const pair = (n: number) => observation(n + 1) && label(n);
    if (pair(i) && (score(i + 1) || numericCard(i + 1) || pair(i + 2))) {
      let end = i + 2;
      while (pair(end)) end += 2;
      if (
        end > i + 2 &&
        label(end) &&
        single(input[end + 1])?.type === "strong" &&
        parseQuantity(texts[end + 1])
      )
        end += 2;
      const intro = out.at(-1);
      const context = intro?.type === "paragraph" && /^(?:假设|Assum)/i.test(value(intro));
      if (context && intro && end >= i + 4) {
        out.pop();
        while (end < input.length && metricLine(texts[end])) end++;
        const first = i;
        i--;
        take("grid", end, "metric-lines", undefined, [
          intro,
          ...input.slice(first, end).map(paragraph),
        ]);
        continue;
      }
      take(
        end === i + 2 ? "metric" : "grid",
        end,
        "label-score",
        undefined,
        input.slice(i, end).map(paragraph),
      );
      continue;
    }
    if (score(i)) {
      take("metric", i + 1, "numeric-heading", undefined, [paragraph(b)]);
      continue;
    }
    if (
      label(i) &&
      /(?:参数|程度|进度|比例|范围|slider|progress)/i.test(text) &&
      /^\d+(?:\.\d+)?%$/.test(texts[i + 1])
    ) {
      take("snapshot", i + 2, "displayed-parameter", "仅保留可见参数，无法确定交互范围与行为。");
      continue;
    }
    if (node?.type === "strong" && (version.test(text) || /层$/.test(text))) {
      const timeline = version.test(text);
      let end = i;
      while (
        single(input[end])?.type === "strong" &&
        (timeline ? version : /层$/).test(texts[end]) &&
        input[end + 1]?.type === "paragraph"
      ) {
        end += 2;
        if (
          timeline &&
          (input[end]?.type === "list" || (label(end) && single(input[end])?.type !== "strong"))
        )
          end++;
      }
      if (end >= i + 4) {
        take(timeline ? "timeline" : "layers", end, "ordered-labels");
        continue;
      }
    }
    if (
      /[(（]\d{4}[)）][：:]$/.test(text) &&
      single(input[i + 1])?.type === "strong" &&
      /^《.+》$/.test(texts[i + 1]) &&
      /^《.+》/.test(texts[i + 2]) &&
      input[i + 3]?.type === "paragraph" &&
      icon(i + 4) &&
      label(i + 5) &&
      doi.test(href(input[i + 6]))
    ) {
      diagnostics.info("favicon-omitted", "来源图标已省略，保留可用的来源名称。");
      take("reference", i + 7, "journal-doi", undefined, [
        ...input.slice(i, i + 4),
        input[i + 5],
        input[i + 6],
      ]);
      continue;
    }
    if ((node?.type === "strong" && /^\d+[.)、]\s*/.test(text)) || doi.test(href(b))) {
      let end = i;
      while (
        end < i + 7 &&
        input[end]?.type === "paragraph" &&
        !doi.test(href(input[end])) &&
        (end === i || single(input[end])?.type !== "strong")
      )
        end++;
      if (doi.test(href(input[end]))) {
        end++;
        const blocks = input.slice(i, end);
        if (icon(end)) {
          diagnostics.info("favicon-omitted", "来源图标已省略，保留可用的来源名称。");
          end++;
          if (label(end) && single(input[end])?.type === "text") blocks.push(input[end++]);
        }
        take("reference", end, "doi", undefined, blocks);
        continue;
      }
    }
    if (icon(i)) {
      diagnostics.info("favicon-omitted", "来源图标已省略，保留可用的来源名称。");
      if (label(i + 1) || (sourceLabel(texts[i + 1]) && single(input[i + 1])?.type === "text"))
        take("reference", i + 2, "source-name", "Incomplete source links", [input[i + 1]]);
      else take("reference", i + 1, "source-icon", "仅有来源图标，未提供正文链接。", []);
      continue;
    }
    if (
      node?.type === "link" &&
      /^https?:\/\//i.test(node.href) &&
      node.children.every((c) => c.type === "text")
    ) {
      const url = new URL(node.href);
      if (
        /\.(png|jpe?g|gif|webp|avif)$/i.test(url.pathname) ||
        url.hostname === "images.openai.com"
      ) {
        const blocks: Block[] = [
          {
            type: "paragraph",
            children: [
              { type: "image", kind: "remote", src: node.href, alt: text, title: node.title },
            ],
          },
        ];
        // Repository blob links lead to a viewer. Never rewrite them into a guessed asset URL.
        if (url.hostname === "github.com" && url.pathname.includes("/blob/")) blocks[0] = b;
        images++;
        take("figure", i + 1, "image-link", "仅保留图像链接，未嵌入远程资源。", blocks);
        continue;
      }
    }
    out.push(b);
  }
  return images >= 2 ? repeatedFigures(out, diagnostics) : out;
}

function repeatedFigures(blocks: Block[], diagnostics: DiagnosticsCollector): Block[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i <= blocks.length - 4; i++) {
    const image = blocks[i],
      title = blocks[i + 1],
      section = blocks[i - 1];
    if (
      image.type !== "semantic" ||
      image.rule !== "image-link@1" ||
      title.type !== "heading" ||
      section?.type !== "heading"
    )
      continue;
    let end = i + 2;
    while (
      end < i + 8 &&
      blocks[end]?.type === "paragraph" &&
      single(blocks[end])?.type === "text" &&
      value(blocks[end]).length <= 32 &&
      !/[。！？.!?]$/.test(value(blocks[end])) &&
      !sourceLabel(value(blocks[end]))
    )
      end++;
    if (end < i + 4 || end === i + 8) continue;
    const key = [section.level, title.level, end - i].join("/");
    const indices = groups.get(key) ?? [];
    indices.push(i);
    groups.set(key, indices);
  }
  const lengths = new Map<number, number>();
  for (const [key, indices] of groups) {
    if (indices.length < 2) continue;
    for (const i of indices) lengths.set(i, Number(key.split("/")[2]));
  }
  if (!lengths.size) return blocks;
  const result: Block[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const length = lengths.get(i);
    if (!length) {
      result.push(blocks[i]);
      continue;
    }
    result.push(
      group(
        "figure",
        blocks.slice(i, i + length),
        "repeated-figure",
        "blocks " + (i + 1) + "–" + (i + length),
      ),
    );
    diagnostics.info("figure-grouped", "Repeated image, heading and short fields");
    i += length - 1;
  }
  return result;
}
