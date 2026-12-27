import { renderConversationInto } from "../render/renderConversation";
import { roleLabel } from "../core/ir";
import type { Conversation } from "../core/types";
import { assertSafeExportTree } from "./exportHtml";
import { digest } from "./cea";
import { storeZip } from "./zip";
import { LIMITS } from "../core/limits";

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const css =
  "body{font:1em/1.6 serif;overflow-wrap:anywhere}img,svg{max-width:100%;height:auto}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid;padding:.2em}.ce-message{margin-block:1em}.ce-swatch{display:inline-block;width:.8em;height:.8em;margin-inline-end:.5em}.ce-media-url{display:none}";
// One reflowable spine item preserves in-document references across messages.
export async function exportEPUB(doc: Conversation, locale: "en" | "zh" = "en") {
  const article = document.createElement("article");
  await renderConversationInto(article, doc, { mode: "export", locale, highlight: false });
  assertSafeExportTree(article);
  const parts: Record<string, string | Uint8Array> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      declaration +
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "book/reader.css": css,
  };
  const images = new Map<string, string>();
  let manifest = "";
  for (const image of article.querySelectorAll("img")) {
    const data = image.getAttribute("src") ?? "";
    const m = /^data:image\/(png|jpeg|gif);base64,([a-z0-9+/=]+)$/i.exec(data);
    if (!m) {
      image.replaceWith(image.alt || "[image]");
      continue;
    }
    let path = images.get(data);
    if (!path) {
      if (images.size >= LIMITS.maxArchiveEntries - 6) throw Error("EPUB image limit");
      const id = "image" + images.size;
      path = id + "." + m[1].toLowerCase();
      parts["book/" + path] = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      images.set(data, path);
      manifest +=
        '<item id="' + id + '" href="' + path + '" media-type="image/' + m[1].toLowerCase() + '"/>';
    }
    image.setAttribute("src", path);
    image.removeAttribute("loading");
    image.removeAttribute("decoding");
    image.removeAttribute("referrerpolicy");
  }
  for (const katex of article.querySelectorAll(".katex")) {
    const math = katex.querySelector("math");
    if (math) katex.replaceWith(math);
  }
  const nav = Array.from(article.querySelectorAll(".ce-message"), (message, i) => {
    const label =
      message.querySelector(".ce-heading")?.textContent || roleLabel(doc.messages[i].role, locale);
    return (
      '<li><a href="content.xhtml#' + message.id + '">' + (i + 1) + " · " + xml(label) + "</a></li>"
    );
  }).join("");
  const title = xml(doc.title || "Conversation");
  const page = (body: string) =>
    declaration +
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' +
    locale +
    '" lang="' +
    locale +
    '"><head><title>' +
    title +
    '</title><link rel="stylesheet" type="text/css" href="reader.css"/></head><body>' +
    body +
    "</body></html>";
  const content = page(new XMLSerializer().serializeToString(article));
  const props = [
    article.querySelector("svg") ? "svg" : "",
    article.querySelector("math") ? "mathml" : "",
  ]
    .filter(Boolean)
    .join(" ");
  parts["book/content.xhtml"] = content;
  parts["book/nav.xhtml"] = page(
    '<nav epub:type="toc"><h1>' + title + "</h1><ol>" + nav + "</ol></nav>",
  );
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  parts["book/package.opf"] =
    declaration +
    '<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:sha256:' +
    (await digest(content)) +
    "</dc:identifier><dc:title>" +
    title +
    "</dc:title><dc:language>" +
    locale +
    '</dc:language><meta property="dcterms:modified">' +
    modified +
    '</meta></metadata><manifest><item id="contents" properties="nav" href="nav.xhtml" media-type="application/xhtml+xml"/><item id="style" href="reader.css" media-type="text/css"/><item id="main" href="content.xhtml" media-type="application/xhtml+xml"' +
    (props ? ' properties="' + props + '"' : "") +
    "/>" +
    manifest +
    '</manifest><spine><itemref idref="main"/></spine></package>';
  for (const file of ["book/content.xhtml", "book/nav.xhtml", "book/package.opf"])
    if (
      new DOMParser()
        .parseFromString(String(parts[file]), "application/xml")
        .querySelector("parsererror")
    )
      throw Error("Invalid EPUB XML");
  return storeZip(parts);
}
