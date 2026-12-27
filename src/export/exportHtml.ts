import {base64,checkAssets,type Asset} from "./assets";
import { DiagnosticsCollector } from "../core/diagnostics";
import { roleLabel, safeFileStem, inlineToPlainText } from "../core/ir";
import { sanitizeHref } from "../core/sanitize";
import type { Conversation, Diagnostic, RenderTimings } from "../core/types";
import { renderConversationInto } from "../render/renderConversation";
import type { Highlighter } from "../render/highlighter";
import type { MermaidResult } from "../render/mermaid";
import documentCss from "../styles/document.css?raw";
import tokensCss from "../styles/tokens.css?raw";
import katexCss from "../generated/katex-inline.css?raw";

import { version } from "../../package.json";
import { walkBlocks } from "../core/ir";
export const APP_VERSION = version;
export const EXPORT_FORMAT = "chat-exportable/offline-html";

export interface OfflineHtmlOptions {
  locale?: "zh" | "en";
  interactive?: boolean;
  assets?: Asset[];
  exportedAt?: string;
  highlighter?: Highlighter;
  mermaidRenderer?: (code: string) => Promise<MermaidResult>;
}

export interface OfflineHtmlResult {
  html: string;
  filename: string;
  issues: Diagnostic[];
  timings: RenderTimings;
}

const EXPORT_TEXT = {
  zh: {
    lang: "zh-CN",
    kicker: "离线文档",
    untitled: "未命名对话",
    exportedPrefix: "导出时间",
    messages: (count: number) => `${count} 条消息`,
    footerTitle: "由 chat-exportable 在本地生成的自包含离线文档。",
    footerPrivacy:
      "文件不包含脚本，不发起任何网络请求，也不包含跟踪代码。外部图片、附件与远程媒体未嵌入，仅保留地址或文字说明。",
    footerSource: "来源：",
    footerRepo: "chat-exportable 项目主页",
  },
  en: {
    lang: "en",
    kicker: "Offline document",
    untitled: "Untitled conversation",
    exportedPrefix: "Exported",
    messages: (count: number) => `${count} ${count === 1 ? "message" : "messages"}`,
    footerTitle: "A self-contained offline document generated locally by chat-exportable.",
    footerPrivacy:
      "The file contains no scripts, makes no network requests, and includes no trackers. External images, attachments, and remote media are not embedded; only their addresses or labels are kept.",
    footerSource: "Source:",
    footerRepo: "chat-exportable project",
  },
} as const;

const SOURCE_NAMES: Record<string, { zh: string; en: string }> = {
  "html-chatgpt": { zh: "ChatGPT 复制内容", en: "ChatGPT clipboard HTML" },
  "html-generic": { zh: "HTML 内容", en: "HTML content" },
  markdown: { zh: "Markdown", en: "Markdown" },
  plain: { zh: "纯文本", en: "Plain text" },
  "conversation-json": { zh: "结构化 JSON", en: "Structured JSON" },
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sourceName(format: string, locale: "zh" | "en"): string {
  return SOURCE_NAMES[format]?.[locale] ?? format;
}

export function assertSafeExportTree(root: Element): void {
  const forbiddenTags = new Set([
    "script",
    "iframe",
    "object",
    "embed",
    "link",
    "meta",
    "base",
    "form",
    "input",
    "button",
    "textarea",
    "select",
    "audio",
    "video",
    "source",
    "track",
    "portal",
    "frame",
    "frameset",
    "applet",
  ]);
  const all = [root, ...root.querySelectorAll("*")];
  for (const el of all) {
    const tag = el.tagName.toLowerCase();
    if (forbiddenTags.has(tag)) {
      throw new Error(`Offline export refused: unexpected <${tag}> element`);
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (/^on/i.test(name)) {
        throw new Error(`Offline export refused: unexpected event handler attribute ${name}`);
      }
      if (["srcdoc", "srcset", "poster", "formaction", "background", "ping"].includes(name)) {
        throw new Error(`Offline export refused: unexpected attribute ${name}`);
      }
      if (name === "src") {
        if (
          tag !== "img" ||
          !/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(attr.value)
        ) {
          throw new Error("Offline export refused: non-embedded resource found in src");
        }
      }
      if (name === "href" || name === "xlink:href") {
        const value = attr.value.trim();
        if (tag==="a"&&el.hasAttribute("download")&&/^data:application\/octet-stream;base64,[A-Za-z0-9+/=]+$/.test(value))continue;
        if (!value.startsWith("#") && sanitizeHref(value) === null) {
          throw new Error(`Offline export refused: unsafe URL in ${name}`);
        }
      }
      if (
        name === "style" &&
        /url\s*\(/i.test(attr.value) &&
        !/url\s*\(\s*['"]?data:/i.test(attr.value)
      ) {
        throw new Error("Offline export refused: external URL in style attribute");
      }
    }
  }
}

export async function buildOfflineHtml(
  conversation: Conversation,
  options: OfflineHtmlOptions = {},
): Promise<OfflineHtmlResult> {
  const locale = options.locale ?? "en";
  const t = EXPORT_TEXT[locale];
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const doc = document.implementation.createHTMLDocument("");

  const article = doc.createElement("article");
  article.className = "ce-doc ce-export-doc";
  article.lang = t.lang;

  const header = doc.createElement("header");
  header.className = "ce-export-header";
  const kicker = doc.createElement("p");
  kicker.className = "ce-export-kicker";
  kicker.textContent = t.kicker;
  const title = doc.createElement("h1");
  title.className = "ce-export-title";
  const titleText = conversation.title.trim() || t.untitled;
  title.textContent = titleText;
  const meta = doc.createElement("p");
  meta.className = "ce-export-meta";
  const date = exportedAt.slice(0, 10);
  meta.textContent = [
    sourceName(conversation.source.format, locale),
    t.messages(conversation.messages.length),
    `${t.exportedPrefix} ${date}`,
    `chat-exportable ${APP_VERSION}`,
  ].join(" · ");
  const first=conversation.messages[0]?.blocks[0];
  const titleAlreadyVisible=first?.type==="heading" && inlineToPlainText(first.children).trim()===titleText;
  if (conversation.stats.headingCount && !titleAlreadyVisible) header.append(kicker,title,meta);
  else header.append(kicker,meta);
  article.appendChild(header);

  const content = doc.createElement("div");
  content.className = "ce-export-content";
  const render = await renderConversationInto(content, conversation, {
    mode: "export",
    locale,
    highlighter: options.highlighter,
    mermaidRenderer: options.mermaidRenderer,
  });
  article.appendChild(content);

  if(conversation.stats.headingCount>=4){
    const toc=doc.createElement("details"),summary=doc.createElement("summary"),links=doc.createElement("ol");
    toc.dataset.ceGenerated="toc";
    summary.textContent=locale==="zh"?"目录":"Contents";
    for(const heading of content.querySelectorAll<HTMLElement>(".ce-heading[id]")){
      const li=doc.createElement("li"),a=doc.createElement("a");
      a.href="#"+heading.id;a.textContent=heading.textContent;li.append(a);links.append(li);
    }
    toc.append(summary,links);header.after(toc);
  }
  checkAssets(options.assets??[]);
  for(const asset of options.assets??[])if(asset.mime==="text/plain"){
    const link=doc.createElement("a"),p=doc.createElement("p");
    link.download=asset.name+".txt";
    link.href="data:application/octet-stream;base64,"+base64(asset.bytes);
    link.textContent=asset.name;p.append(link);article.append(p);
  }
  assertSafeExportTree(article);

  const sheet = doc.createElement("div");
  sheet.className = "ce-export-sheet";
  sheet.appendChild(article);

  const footer = doc.createElement("footer");
  footer.className = "ce-export-footer";
  const p1 = doc.createElement("p");
  p1.textContent = t.footerTitle;
  const p2 = doc.createElement("p");
  p2.textContent = t.footerPrivacy;
  let script = "",
    policy = "";
  if (options.interactive) {
    const models: unknown[] = [];
    for (const msg of conversation.messages)
      walkBlocks(msg.blocks, (b) => {
        if (b.type === "semantic" && b.interaction) models.push(b.interaction);
      });
    if (!models.length) throw Error(locale === "zh" ? "无可恢复交互" : "No recovered interactions");
    const runtime = (await import("../generated/reader.txt?raw")).default;
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
    policy = "; script-src 'nonce-" + nonce + "'; connect-src 'none'; object-src 'none'";
    script = '<script nonce="' + nonce + '">' + runtime + "</script>";
    const roots = article.querySelectorAll<HTMLElement>("[data-ce-widget]");
    if (roots.length !== models.length) throw Error("Interaction mismatch");
    roots.forEach((el, i) => {
      el.dataset.ceWidget = JSON.stringify(models[i]);
    });
    kicker.textContent = locale === "zh" ? "离线交互文档" : "Interactive HTML";
    p2.textContent =
      locale === "zh"
        ? "仅含项目离线运行时，交互等级不代表原平台认证。"
        : "Local reader runtime only. Interaction grades do not certify original behavior.";
  }
  const p3 = doc.createElement("p");
  p3.textContent = `${t.footerSource} `;
  const link = doc.createElement("a");
  link.href = "https://github.com/styayur/chat-exportable";
  link.rel = "noopener noreferrer";
  link.textContent = t.footerRepo;
  p3.appendChild(link);
  footer.append(p1, p2, p3);

  const body = doc.createElement("body");
  body.className = "ce-export-body";
  body.append(sheet, footer);

  const css = [tokensCss, documentCss, conversation.stats.mathCount > 0 ? katexCss : ""]
    .filter(Boolean)
    .join("\n")
    .replace(/<\/style/gi, "<\\/style");

  const csp =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";
  const htmlLang = locale === "zh" ? "zh-CN" : "en";
  const html = `<!doctype html>
<html lang="${htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}${policy}">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<meta name="generator" content="chat-exportable ${APP_VERSION}">
<meta name="chat-exportable-export" content="${options.interactive ? "chat-exportable/interactive-html" : EXPORT_FORMAT}">
<title>${escapeHtml(titleText)}</title>
<style>
${css}
</style>
</head>
${body.outerHTML.slice(0, -7)}${script}</body>
</html>
`;

  const stem = safeFileStem(titleText, "conversation");
  const issues = new DiagnosticsCollector();
  issues.merge(render.issues.list());
  return {
    html,
    filename: `${stem}${options.interactive ? "-interactive" : ""}.html`,
    issues: issues.list(),
    timings: render.timings,
  };
}

export function describeExportSource(conversation: Conversation, locale: "zh" | "en"): string {
  return sourceName(conversation.source.format, locale);
}

export function exportRoleLabel(
  role: Parameters<typeof roleLabel>[0],
  locale: "zh" | "en",
): string {
  return roleLabel(role, locale);
}
