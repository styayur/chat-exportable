import type { DiagnosticsCollector } from "../diagnostics";
import { stripControlChars, stripZeroWidth } from "../sanitize";
import type { Block, Inline, Role } from "../types";
import { createHtmlState } from "./html";
import { createMarkdownContext, markdownToBlocks } from "./markdown";
import type { ParsedMessage } from "./types";

const ROLE_MARKER_SOURCE =
  "You said|ChatGPT said|User|Assistant|System|Tool|你说|ChatGPT\\s*说|用户|助手|系统|工具";

const ROLE_MARKER_RE = new RegExp(
  `^[ \\t]{0,3}(${ROLE_MARKER_SOURCE})[ \\t]*[:：][ \\t]*(.*)$`,
  "i",
);

const FENCE_RE = /^[ \t]{0,3}(`{3,}|~{3,})/;

interface RawSegment {
  role: Role;
  content: string;
  marker?: string;
}

function mapMarker(marker: string): Role {
  const key = marker.toLowerCase().replace(/\s+/g, " ").trim();
  if (key === "you said" || key === "user" || key === "你说" || key === "用户") return "user";
  if (
    key === "chatgpt said" ||
    key === "chatgpt 说" ||
    key === "assistant" ||
    key === "助手"
  ) {
    return "assistant";
  }
  if (key === "system" || key === "系统") return "system";
  if (key === "tool" || key === "工具") return "tool";
  return "unknown";
}

export function hasPlainRoleMarkers(text: string): boolean {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let fence: { char: string; length: number } | null = null;
  for (const line of lines) {
    const fenceMatch = FENCE_RE.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.char &&
        fenceMatch[1].length >= fence.length &&
        line.slice(fenceMatch[0].length).trim() === ""
      ) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length };
      continue;
    }
    if (ROLE_MARKER_RE.test(line)) return true;
  }
  return false;
}

export function splitPlainDialogue(text: string): { segments: RawSegment[]; hadMarkers: boolean } {
  const normalized = stripZeroWidth(text).replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const segments: RawSegment[] = [];
  let current: RawSegment | null = null;
  let preamble: string[] = [];
  let fence: { char: string; length: number } | null = null;
  let hadMarkers = false;

  const pushPreamble = (): void => {
    const content = preamble.join("\n").trim();
    if (content) segments.push({ role: "unknown", content });
    preamble = [];
  };

  for (const line of lines) {
    const fenceMatch = FENCE_RE.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.char &&
        fenceMatch[1].length >= fence.length &&
        line.slice(fenceMatch[0].length).trim() === ""
      ) {
        fence = null;
      }
    } else if (fenceMatch) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length };
    } else {
      const markerMatch = ROLE_MARKER_RE.exec(line);
      if (markerMatch) {
        hadMarkers = true;
        if (current) segments.push(current);
        else pushPreamble();
        const marker = markerMatch[1];
        const rest = markerMatch[2] ?? "";
        current = {
          role: mapMarker(marker),
          content: rest,
          marker,
        };
        continue;
      }
    }
    if (current) current.content += `\n${line}`;
    else preamble.push(line);
  }
  if (current) segments.push(current);
  else pushPreamble();
  return {
    segments: segments.map((segment) => ({ ...segment, content: segment.content.trim() })),
    hadMarkers,
  };
}

export function parsePlainDialogue(
  text: string,
  diagnostics: DiagnosticsCollector,
  options: { literalWhenNoMarkers?: boolean } = {},
): ParsedMessage[] {
  const { segments, hadMarkers } = splitPlainDialogue(text);
  const htmlState = createHtmlState(diagnostics, document);
  const out: ParsedMessage[] = [];
  if (!hadMarkers && segments.some((segment) => segment.role === "unknown")) {
    diagnostics.info(
      "plain-text",
      "未检测到角色标记或 Markdown 结构，按纯文本保留段落与换行。",
    );
    for (const segment of segments) {
      out.push({
        role: "unknown",
        blocks: plainTextToBlocks(segment.content),
      });
    }
    return out;
  }
  if (segments[0]?.role === "unknown") {
    diagnostics.info(
      "preamble-preserved",
      "角色标记之前的内容已作为未标注消息原样保留。",
    );
  }
  for (const segment of segments) {
    const blocks = markdownToBlocks(segment.content, createMarkdownContext(diagnostics, htmlState));
    if (!blocks.length) continue;
    out.push({
      role: segment.role,
      ...(segment.role === "unknown" && segment.marker ? { roleLabel: segment.marker } : {}),
      blocks,
    });
  }
  if (!hadMarkers && options.literalWhenNoMarkers && !out.length && text.trim()) {
    out.push({ role: "unknown", blocks: plainTextToBlocks(text) });
  }
  return out;
}

export function plainTextToBlocks(text: string): Block[] {
  const normalized = stripControlChars(stripZeroWidth(text))
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ");
  const paragraphs = normalized.split(/\n[ \t]*\n+/);
  const blocks: Block[] = [];
  for (const paragraph of paragraphs) {
    const lines = paragraph.split("\n");
    if (!lines.some((line) => line.trim())) continue;
    const children: Inline[] = [];
    lines.forEach((line, index) => {
      if (line) children.push({ type: "text", value: line });
      if (index < lines.length - 1) children.push({ type: "break" });
    });
    const cleaned = trimPlainInlines(children);
    if (cleaned.length) blocks.push({ type: "paragraph", children: cleaned });
  }
  return blocks;
}

function trimPlainInlines(inlines: Inline[]): Inline[] {
  const out = [...inlines];
  while (out.length && out[0].type === "break") out.shift();
  while (out.length && out[out.length - 1].type === "break") out.pop();
  const first = out[0];
  if (first?.type === "text") {
    first.value = first.value.replace(/^[ \t]+/, "");
    if (!first.value) out.shift();
  }
  const last = out[out.length - 1];
  if (last?.type === "text") {
    last.value = last.value.replace(/[ \t]+$/, "");
    if (!last.value) out.pop();
  }
  return out;
}
