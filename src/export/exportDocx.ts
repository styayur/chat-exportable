import { seriesMarks } from "../core/geometry";
import { roleLabel } from "../core/ir";
import { readingSnapshot } from "../core/interaction/runtime";
import { sanitizeHref } from "../core/sanitize";
import type { Block, Conversation, Inline } from "../core/types";

import { storeZip } from "./zip";
import { equation } from "./omml";
import { tableGrid } from "../core/tableGrid";
import { blocksToPlainText, walkBlocks } from "../core/ir";

function packageXml(parts: Record<string, string>, media: Record<string, Uint8Array>) {
  return storeZip({
    ...Object.fromEntries(
      Object.entries(parts).map(([key, body]) => [
        key,
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body,
      ]),
    ),
    ...media,
  });
}

function xml(s: string) {
  return s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const relationships = (body: string) =>
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  body +
  "</Relationships>";
const rel = (id: string, type: string, target: string, external = false) =>
  '<Relationship Id="' +
  id +
  '" Type="' +
  office +
  "/" +
  type +
  '" Target="' +
  xml(target) +
  '"' +
  (external ? ' TargetMode="External"' : "") +
  "/>";
const run = (s: string, style = "") =>
  "<w:r><w:rPr>" +
  style +
  '</w:rPr><w:t xml:space="preserve">' +
  xml(s).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">') +
  "</w:t></w:r>";
const mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
export function exportDOCX(doc: Conversation, options: { locale?: "zh" | "en" } = {}) {
  const media: Record<string, Uint8Array> = {};
  const images: string[] = [];
  const notes = new Map<string, { id: number; body: Block[]; used: boolean }>();
  for (const message of doc.messages)
    walkBlocks(message.blocks, (b) => {
      if (b.type === "blockquote" && b.footnote && !notes.has(b.footnote))
        notes.set(b.footnote, { id: notes.size + 1, body: b.blocks, used: false });
    });
  let insideNote = false;
  function image(src: string, alt: string) {
    const match = /^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/.exec(src);
    if (!match || src.length > 2500000) return run(alt);
    try {
      const bytes = Uint8Array.from(atob(match[2]), (x) => x.charCodeAt(0));
      const ext = match[1],
        id = "image" + (images.length + 1),
        path = "media/" + id + "." + ext;
      if (
        !(
          (ext === "png" && bytes[0] === 137 && bytes[1] === 80) ||
          (ext === "jpeg" && bytes[0] === 255 && bytes[1] === 216) ||
          (ext === "gif" && bytes[0] === 71 && bytes[1] === 73)
        )
      )
        return run(alt);
      media["word/" + path] = bytes;
      images.push(rel(id, "image", path));
      const view = new DataView(bytes.buffer);
      const ratio =
        ext === "png" && bytes.length > 24 ? view.getUint32(20) / view.getUint32(16) : 1;
      const w = Math.round(Math.min(4100000, 5200000 / (ratio || 1))),
        h = Math.round(w * (ratio || 1));
      const size = ' cx="' + w + '" cy="' + h + '"/>';
      return (
        "<w:r><w:drawing><wp:inline><wp:extent" +
        size +
        '<wp:docPr id="' +
        images.length +
        '" name="' +
        id +
        '" descr="' +
        xml(alt) +
        '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="' +
        id +
        '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' +
        id +
        '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext' +
        size +
        ' </a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
      );
    } catch {
      return run(alt);
    }
  }
  const urls = new Map<string, string>();
  function link(raw: string, content: string) {
    if (insideNote) return content;
    const url = sanitizeHref(raw);
    if (!url || !/^(https?:|mailto:)/i.test(url)) return content;
    const id = urls.get(url) ?? "link" + urls.size;
    urls.set(url, id);
    return '<w:hyperlink r:id="' + id + '">' + content + "</w:hyperlink>";
  }
  const blue = '<w:color w:val="215F87"/><w:u w:val="single"/>';
  function inlines(nodes: Inline[], style = ""): string {
    return nodes
      .map((n) => {
        if (!insideNote && n.type === "sup" && n.footnote) {
          const note = notes.get(n.footnote);
          if (note) {
            note.used = true;
            return '<w:r><w:footnoteReference w:id="' + note.id + '"/></w:r>';
          }
        }
        switch (n.type) {
          case "text":
            return run(n.value, style);
          case "inlineCode":
            return run(n.value, mono + style);
          case "math":
            return (!n.fallback && equation(n.tex, xml)) || run(n.tex, style);
          case "break":
            return "<w:r><w:br/></w:r>";
          case "link":
            return link(n.href, inlines(n.children, style + blue));
          case "attachment":
            return n.available && n.href ? link(n.href, run(n.name, blue)) : run(n.name);
          case "image":
            if (n.kind === "data" && !insideNote) return image(n.src, n.alt);
            return n.kind === "remote"
              ? link(n.src, run(n.alt || n.src, blue))
              : run(n.alt || n.title || "");
          default:
            return inlines(
              n.children,
              style +
                {
                  strong: "<w:b/>",
                  emphasis: "<w:i/>",
                  delete: "<w:strike/>",
                  sub: '<w:vertAlign w:val="subscript"/>',
                  sup: '<w:vertAlign w:val="superscript"/>',
                  mark: '<w:highlight w:val="yellow"/>',
                  kbd: mono,
                }[n.type],
            );
        }
      })
      .join("");
  }
  const paragraph = (body: string, depth: number, level = 0, numbering = "") => {
    const title = level > 0 ? '<w:pStyle w:val="Heading' + level + '"/><w:keepNext/>' : "";
    return (
      "<w:p><w:pPr>" +
      title +
      "<w:widowControl/>" +
      numbering +
      '<w:spacing w:after="' +
      (depth ? 70 : 130) +
      '"/><w:ind w:left="' +
      Math.min(8, depth) * 240 +
      '"/></w:pPr>' +
      body +
      "</w:p>"
    );
  };
  const numbers: string[] = [];
  function blocks(items: Block[], depth = 0): string {
    return items
      .map((b) => {
        switch (b.type) {
          case "paragraph":
          case "heading":
            return paragraph(inlines(b.children), depth, b.type === "heading" ? b.level : 0);
          case "code":
          case "mermaid":
            return paragraph(run(b.code, mono), depth);
          case "math":
            return paragraph((!b.fallback && equation(b.tex, xml)) || run(b.tex), depth);
          case "thematicBreak":
            return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:color="B0B8C0"/></w:pBdr></w:pPr></w:p>';
          case "blockquote":
            if (b.footnote && notes.get(b.footnote)?.used && !insideNote) return "";
            return blocks(b.blocks, depth + 1);
          case "list": {
            const id = numbers.length + 1;
            numbers.push(
              '<w:num w:numId="' +
                id +
                '"><w:abstractNumId w:val="' +
                Number(b.ordered) +
                '"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="' +
                (b.ordered ? Math.min(2147483647, b.start) : 1) +
                '"/></w:lvlOverride></w:num>',
            );
            const num = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + id + '"/></w:numPr>';
            return b.items
              .map((item) => {
                const [first, ...rest] = item.blocks;
                const mark = item.checked === null ? "" : run(item.checked ? "☑ " : "☐ ");
                const para = first?.type === "paragraph";
                return (
                  paragraph(mark + (para ? inlines(first.children) : ""), depth + 1, 0, num) +
                  blocks(para ? rest : item.blocks, depth + 1)
                );
              })
              .join("");
          }
          case "table": {
            const { rows, width } = tableGrid(b);
            const grid = '<w:gridCol w:w="' + Math.max(1, Math.floor(9000 / width)) + '"/>';
            return (
              '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' +
              ["top", "left", "bottom", "right", "insideH", "insideV"]
                .map((k) => "<w:" + k + ' w:val="single" w:sz="4" w:color="D5DBE0"/>')
                .join("") +
              "</w:tblBorders></w:tblPr><w:tblGrid>" +
              grid.repeat(Math.min(256, width)) +
              "</w:tblGrid>" +
              rows
                .map(
                  (r) =>
                    "<w:tr><w:trPr><w:cantSplit/>" +
                    (r.header ? "<w:tblHeader/>" : "") +
                    "</w:trPr>" +
                    r.cells
                      .map((c) => {
                        const body = blocks(c.blocks);
                        return (
                          "<w:tc><w:tcPr>" +
                          (c.colspan ? '<w:gridSpan w:val="' + c.colspan + '"/>' : "") +
                          (c.merge ? '<w:vMerge w:val="' + c.merge + '"/>' : "") +
                          (c.header ? '<w:shd w:fill="EDF2F5"/>' : "") +
                          "</w:tcPr>" +
                          body +
                          (body.endsWith("</w:p>") ? "" : "<w:p/>") +
                          "</w:tc>"
                        );
                      })
                      .join("") +
                    "</w:tr>",
                )
                .join("") +
              "</w:tbl>"
            );
          }
          case "semantic": {
            if (b.rule === "chart-frame@1") {
              const chart = b.blocks.find((c) => c.type === "semantic" && c.geometry);
              const legend = b.blocks.find((c) => c.type === "semantic" && c.rule === "legend@1");
              if (chart?.type === "semantic" && chart.geometry && legend?.type === "semantic") {
                const marks = seriesMarks(chart.geometry);
                const keys = legend.blocks.map((n) =>
                  n.type === "semantic" ? n.layout?.swatch?.toLowerCase() : undefined,
                );
                const grouped = keys.map((k) => (k ? marks.get(k) : undefined));
                if (
                  new Set(keys).size === keys.length &&
                  grouped.every((group) => group?.length && group.every(Boolean))
                ) {
                  return b.blocks
                    .map((child) =>
                      child !== legend
                        ? blocks([child], depth)
                        : legend.blocks
                            .map((entry, i) => {
                              const key = keys[i]!;
                              const style = /^#[0-9a-f]{6}$/.test(key)
                                ? '<w:color w:val="' + key.slice(1) + '"/>'
                                : "";
                              return paragraph(
                                run("■ ", style) +
                                  run(blocksToPlainText([entry]), "<w:b/>") +
                                  run("   " + grouped[i]!.join("   /   ")),
                                depth,
                              );
                            })
                            .join(""),
                    )
                    .join("");
                }
              }
            }
            const l = b.layout;
            const header = [
              l?.label,
              l?.arrow,
              l?.segments?.map((s) => s.percent + "%").join(" / "),
            ]
              .filter(Boolean)
              .join(" ");
            const childDepth =
              depth +
              ((l && ["card", "column", "group", "container"].includes(l.kind)) ||
              b.kind === "details" ||
              b.kind === "figure"
                ? 1
                : 0);
            const content = b.interaction?.version === 2 ? "" : blocks(b.blocks, childDepth);
            return (
              (header ? paragraph(run(header, "<w:b/>"), depth) : "") +
              content +
              (b.interaction ? paragraph(run(readingSnapshot(b.interaction)), depth) : "")
            );
          }
          default:
            throw new TypeError("Unknown document block");
        }
      })
      .join("");
  }
  const body = doc.messages
    .map(
      (m) =>
        (doc.messages.length > 1
          ? paragraph(run(m.roleLabel || roleLabel(m.role, options.locale ?? "en")), 0, 1)
          : "") + blocks(m.blocks),
    )
    .join("");
  const styles = [1, 2, 3, 4, 5, 6]
    .map(
      (i) =>
        '<w:style w:type="paragraph" w:styleId="Heading' +
        i +
        '"><w:name w:val="heading ' +
        i +
        '"/><w:qFormat/><w:pPr><w:outlineLvl w:val="' +
        (i - 1) +
        '"/></w:pPr><w:rPr><w:b/><w:sz w:val="' +
        (36 - 2 * i) +
        '"/></w:rPr></w:style>',
    )
    .join("");
  const abstract = ["bullet", "decimal"]
    .map(
      (fmt, i) =>
        '<w:abstractNum w:abstractNumId="' +
        i +
        '"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="' +
        fmt +
        '"/><w:lvlText w:val="' +
        (i ? "%1." : "•") +
        '"/></w:lvl></w:abstractNum>',
    )
    .join("");
  insideNote = true;
  const footnotes = Array.from(notes.values())
    .filter((x) => x.used)
    .map(
      (note) =>
        '<w:footnote w:id="' +
        note.id +
        '"><w:p><w:r><w:footnoteRef/></w:r></w:p>' +
        blocks(note.body) +
        "</w:footnote>",
    )
    .join("");
  const ns =
    ' xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  return packageXml(
    {
      ...(footnotes
        ? {
            "word/footnotes.xml":
              '<w:footnotes xmlns:w="' + word + '"' + ns + ">" + footnotes + "</w:footnotes>",
          }
        : {}),
      "[Content_Types].xml":
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>' +
        ["document", "styles", "numbering", ...(footnotes ? ["footnotes"] : [])]
          .map(
            (k) =>
              '<Override PartName="/word/' +
              k +
              '.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' +
              (k === "document" ? "document.main" : k) +
              '+xml"/>',
          )
          .join("") +
        "</Types>",
      "_rels/.rels": relationships(rel("root", "officeDocument", "word/document.xml")),
      "word/document.xml":
        '<w:document xmlns:w="' +
        word +
        '" xmlns:r="' +
        office +
        '"' +
        ns +
        "><w:body>" +
        (doc.stats.headingCount >= 4
          ? '<w:p><w:fldSimple w:instr="TOC \\o &quot;1-3&quot; \\h" w:dirty="true"/></w:p>'
          : "") +
        body +
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>',
      "word/styles.xml": '<w:styles xmlns:w="' + word + '">' + styles + "</w:styles>",
      "word/numbering.xml":
        '<w:numbering xmlns:w="' + word + '">' + abstract + numbers.join("") + "</w:numbering>",
      "word/_rels/document.xml.rels": relationships(
        images.join("") +
          (footnotes ? rel("footnotes", "footnotes", "footnotes.xml") : "") +
          rel("styles", "styles", "styles.xml") +
          rel("numbering", "numbering", "numbering.xml") +
          Array.from(urls, ([url, id]) => rel(id, "hyperlink", url, true)).join(""),
      ),
    },
    media,
  );
}
