import { safeFileStem } from "../core/ir";
import { conversationToJson } from "../core/serialize/toJson";
import { conversationToMarkdown } from "../core/serialize/toMarkdown";
import type { Conversation } from "../core/types";
import type { Locale } from "../ui/i18n";
import { buildOfflineHtml, type OfflineHtmlOptions, type OfflineHtmlResult } from "./exportHtml";

export interface ExportFile {
  filename: string;
  content: string;
  mime: string;
}

export function downloadFile(file: ExportFile | { filename:string;content:Uint8Array<ArrayBuffer>;mime:string }): void {
  const blob = new Blob([file.content], { type: file.mime+(typeof file.content==="string"?";charset=utf-8":"") });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function buildHtmlFile(
  conversation: Conversation,
  locale: Locale,
  options: Omit<OfflineHtmlOptions, "locale"> = {},
): Promise<{ file: ExportFile; result: OfflineHtmlResult }> {
  const result = await buildOfflineHtml(conversation, { ...options, locale });
  return {
    file: { filename: result.filename, content: result.html, mime: "text/html" },
    result,
  };
}

export function buildMarkdownFile(conversation: Conversation, locale: Locale): ExportFile {
  const stem = safeFileStem(conversation.title, "conversation");
  return {
    filename: `${stem}.md`,
    content: conversationToMarkdown(conversation, { locale }),
    mime: "text/markdown",
  };
}

export function buildJsonFile(conversation: Conversation): ExportFile {
  const stem = safeFileStem(conversation.title, "conversation");
  return {
    filename: `${stem}.json`,
    content: conversationToJson(conversation, true),
    mime: "application/json",
  };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
