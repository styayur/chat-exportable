import { roleLabel } from "../core/ir";
import { readingSnapshot } from "../core/interaction/runtime";
import { sanitizeHref } from "../core/sanitize";
import type { Block, Conversation, Inline } from "../core/types";

// Fixed package paths, STORE only. No templates, remote images, fields or macros.
function packageXml(parts: Record<string, string>) {
  const utf8 = new TextEncoder();
  const files = Object.entries(parts).map(([path, xml]) => {
    const data = utf8.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml);
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return { name: utf8.encode(path), data, crc: ~crc, offset: 0 };
  });
  const bytes = new Uint8Array(
    files.reduce((n, f) => n + 76 + 2 * f.name.length + f.data.length, 22),
  );
  const view = new DataView(bytes.buffer);
  let pos = 0;
  const short = (n: number) => {
    view.setUint16(pos, n, true);
    pos += 2;
  };
  const long = (n: number) => {
    view.setUint32(pos, n, true);
    pos += 4;
  };
  const write = (v: Uint8Array) => {
    bytes.set(v, pos);
    pos += v.length;
  };
  const fields = (file: (typeof files)[number]) => {
    short(20);
    short(0);
    short(0);
    short(0);
    short(33);
    long(file.crc);
    long(file.data.length);
    long(file.data.length);
    short(file.name.length);
    short(0);
  };
  for (const file of files) {
    file.offset = pos;
    long(0x04034b50);
    fields(file);
    write(file.name);
    write(file.data);
  }
  const start = pos;
  for (const file of files) {
    long(0x02014b50);
    short(20);
    fields(file);
    short(0);
    short(0);
    short(0);
    long(0);
    long(file.offset);
    write(file.name);
  }
  const size = pos - start;
  long(0x06054b50);
  short(0);
  short(0);
  short(files.length);
  short(files.length);
  long(size);
  long(start);
  short(0);
  return bytes;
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
  const urls = new Map<string, string>();
  function link(raw: string, content: string) {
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
        switch (n.type) {
          case "text":
            return run(n.value, style);
          case "inlineCode":
            return run(n.value, mono + style);
          case "math":
            return run(n.tex, style);
          case "break":
            return "<w:r><w:br/></w:r>";
          case "link":
            return link(n.href, inlines(n.children, style + blue));
          case "attachment":
            return n.available && n.href ? link(n.href, run(n.name, blue)) : run(n.name);
          case "image":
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
            return paragraph(run(b.tex), depth);
          case "thematicBreak":
            return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:color="B0B8C0"/></w:pBdr></w:pPr></w:p>';
          case "blockquote":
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
            const width = Math.max(
              1,
              ...b.rows.map((r) => r.cells.reduce((n, c) => n + (c.colspan ?? 1), 0)),
            );
            const grid = '<w:gridCol w:w="' + Math.max(1, Math.floor(9000 / width)) + '"/>';
            return (
              '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' +
              ["top", "left", "bottom", "right", "insideH", "insideV"]
                .map((k) => "<w:" + k + ' w:val="single" w:sz="4" w:color="D5DBE0"/>')
                .join("") +
              "</w:tblBorders></w:tblPr><w:tblGrid>" +
              grid.repeat(Math.min(256, width)) +
              "</w:tblGrid>" +
              b.rows
                .map(
                  (r) =>
                    "<w:tr>" +
                    (r.header ? "<w:trPr><w:tblHeader/></w:trPr>" : "") +
                    r.cells
                      .map((c) => {
                        const body = blocks(c.blocks);
                        return (
                          "<w:tc><w:tcPr>" +
                          (c.colspan ? '<w:gridSpan w:val="' + c.colspan + '"/>' : "") +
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
  return packageXml({
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      ["document", "styles", "numbering"]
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
      '"><w:body>' +
      body +
      "<w:sectPr/></w:body></w:document>",
    "word/styles.xml": '<w:styles xmlns:w="' + word + '">' + styles + "</w:styles>",
    "word/numbering.xml":
      '<w:numbering xmlns:w="' + word + '">' + abstract + numbers.join("") + "</w:numbering>",
    "word/_rels/document.xml.rels": relationships(
      rel("styles", "styles", "styles.xml") +
        rel("numbering", "numbering", "numbering.xml") +
        Array.from(urls, ([url, id]) => rel(id, "hyperlink", url, true)).join(""),
    ),
  });
}
