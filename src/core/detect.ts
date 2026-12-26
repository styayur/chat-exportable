import { hasChatGptMarkers } from "./adapters/chatgpt";
import { hasPlainRoleMarkers } from "./adapters/plain";
import { stripZeroWidth } from "./sanitize";
import type { RawClipboardInput, SourceFormat } from "./types";

export interface DetectionResult {
  format: SourceFormat;
  adapter: "chatgpt-html" | "generic-html" | "markdown" | "plain-dialogue" | "plain-text";
  reason: string;
}

const SUBSTANTIVE_HTML_RE =
  /<(?:user-query|model-response|p|div|section|article|main|header|footer|nav|aside|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|pre|blockquote|img\s|hr|figure|figcaption|dl|dt|dd|details|summary|math|mjx-container|annotation|svg|input|progress|meter|canvas|iframe|form|video|audio)\b/i;

const MARKDOWN_SIGNALS: Array<{ name: string; pattern: RegExp }> = [
  { name: "diagram-style", pattern: /^\\?#chatgpt-mermaid-/m },
  { name: "fenced-code", pattern: /(?:^|\n)[ \t]{0,3}(?:```|~~~)/ },
  { name: "heading", pattern: /(?:^|\n)[ \t]{0,3}#{1,6}[ \t]+\S/ },
  { name: "list", pattern: /(?:^|\n)[ \t]{0,3}(?:[-*+][ \t]+\S|\d+[.)][ \t]+\S)/ },
  { name: "blockquote", pattern: /(?:^|\n)[ \t]{0,3}>[ \t]?\S/ },
  { name: "table", pattern: /(?:^|\n)[^\n]*\|[^\n]*\n[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*\|/ },
  { name: "display-math", pattern: /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/ },
  { name: "latex-env", pattern: /\\begin\{(?:aligned|cases|[bpvVB]?matrix|equation|align|gather|multline|eqnarray)\*?\}/ },
  { name: "inline-math", pattern: /\\\([\s\S]{1,6000}?\\\)|(?:^|[\s(])\$(?!\s)[^$\n]+?\$(?=$|[\s).,;:!?])/m },
  { name: "emphasis", pattern: /(?:\*\*|__)[^\n]+?(?:\*\*|__)|(?:^|[\s(])\*[^*\n]+\*(?=$|[\s).,;:!?])/m },
  { name: "link", pattern: /!?\[[^\]\n]*\]\([^)\n]+\)/ },
  { name: "inline-code", pattern: /`[^`\n]+`/ },
  { name: "rule", pattern: /(?:^|\n)[ \t]{0,3}(?:---+|\*\*\*+|___+)[ \t]*(?:\n|$)/ },
];

export function hasMarkdownSignals(text: string): boolean {
  return MARKDOWN_SIGNALS.some((signal) => signal.pattern.test(text));
}

function stripInactiveHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<head\b[\s\S]*?<\/head>/gi, " ");
}

function htmlHasContent(html: string): boolean {
  const withoutHead = stripInactiveHtml(html);
  const text = withoutHead.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").trim();
  if (text.length > 0) return true;
  return /<(?:img|input|canvas|hr|table|math|svg|mjx-container)\b/i.test(withoutHead);
}

export function detectFormat(input: RawClipboardInput): DetectionResult {
  const html = stripZeroWidth(input.html ?? "");
  const text = stripZeroWidth(input.text ?? "");
  const hasHtml = html.trim().length > 0;
  const hasText = text.trim().length > 0;
  const activeHtml = stripInactiveHtml(html);
  const substantiveHtml = hasHtml && (hasChatGptMarkers(activeHtml) || SUBSTANTIVE_HTML_RE.test(activeHtml));

  if (substantiveHtml) {
    if (hasChatGptMarkers(activeHtml)) {
      return {
        format: "html-chatgpt",
        adapter: "chatgpt-html",
        reason: "ChatGPT / Markdown HTML markers found",
      };
    }
    return {
      format: "html-generic",
      adapter: "generic-html",
      reason: "Structured HTML markup found",
    };
  }

  if (hasText) {
    if (hasPlainRoleMarkers(text)) {
      return {
        format: "plain",
        adapter: "plain-dialogue",
        reason: "Explicit role labels found in plain text",
      };
    }
    if (hasMarkdownSignals(text)) {
      return {
        format: "markdown",
        adapter: "markdown",
        reason: "Markdown syntax signals found",
      };
    }
    return {
      format: "plain",
      adapter: "plain-text",
      reason: "No structured HTML or Markdown signals; preserving plain text",
    };
  }

  if (hasHtml && htmlHasContent(html)) {
    return {
      format: "html-generic",
      adapter: "generic-html",
      reason: "HTML-only clipboard with extractable content",
    };
  }

  return {
    format: "plain",
    adapter: "plain-text",
    reason: "Empty or unstructured input",
  };
}
