import { buildConversation } from "./conversation";
import { computeStats, deriveTitle } from "./ir";
import { LIMITS } from "./limits";
import { parseQuantity, sourceLabel } from "./numeric";
import type { Block, Conversation, ParseResult } from "./types";

export interface Patch {
  start: number;
  remove: number;
  inserted: Block[];
}
export function difference(old: string, next: string) {
  const n = Math.min(old.length, next.length);
  let from = 0,
    tail = 0;
  while (from < n && old.charCodeAt(from) === next.charCodeAt(from)) from++;
  while (
    tail < n - from &&
    old.charCodeAt(old.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)
  )
    tail++;
  return {
    from,
    removed: old.slice(from, old.length - tail),
    inserted: next.slice(from, next.length - tail),
  };
}

// A proof of locality for the plain subset. The separators, block count,
// syntax and normalized text must all agree with the last successful parse.
// Anything that could participate in a list, definition, model, entity,
// metric group or multiline syntax is deliberately outside this subset.
function isolated(line: string) {
  const body = line.replace(/^#{1,6} /, "").trimEnd();
  return (
    body.length > 0 &&
    /^[\p{L}][\p{L}\p{M}\d ，。！？、]*$/u.test(body) &&
    !parseQuantity(body) &&
    !sourceLabel(body) &&
    !/^(?:range|number) /i.test(body)
  );
}
export function localParse(
  previous: Conversation,
  value: string,
): { result: ParseResult; patch: Patch; pairs: Map<object, object> } | undefined {
  const start = performance.now();
  if (
    previous.source.format !== "markdown" ||
    previous.source.raw.html ||
    previous.messages.length !== 1 ||
    value.length > LIMITS.maxTextChars ||
    !value ||
    value.includes("\r")
  )
    return;
  const old = previous.source.raw.text;
  const msg = previous.messages[0];
  const before = old.split("\n\n", LIMITS.maxBlocks + 1);
  if (
    before.length !== msg.blocks.length ||
    before.some((line, i) => {
      const block = msg.blocks[i];
      if (
        (block.type !== "paragraph" && block.type !== "heading") ||
        block.children.length !== 1 ||
        block.children[0].type !== "text" ||
        !isolated(line)
      )
        return true;
      return (
        (block.type === "heading" ? "#".repeat(block.level) + " " : "") +
          block.children[0].value !==
        line.trimEnd()
      );
    })
  )
    return;
  const next = value.split("\n\n", LIMITS.maxBlocks + 1);
  if (next.length > LIMITS.maxBlocks || !next.some((s) => s.startsWith("#"))) return;
  let i = 0,
    tail = 0;
  const n = Math.min(before.length, next.length);
  while (i < n && before[i] === next[i]) i++;
  while (tail < n - i && before.at(-tail - 1) === next.at(-tail - 1)) tail++;
  const changed = next.slice(i, next.length - tail);
  const remove = before.length - i - tail;
  if (changed.length + remove > 8 || !changed.every(isolated)) return;
  // A temporary heading forces the same Markdown parser for a paragraph-only slice.
  const parsed = changed.length
    ? buildConversation({ html: "", text: "# Local\n\n" + changed.join("\n\n") }).conversation
    : undefined;
  const inserted = parsed?.messages[0].blocks.slice(1) ?? [];
  if (
    inserted.length !== changed.length ||
    inserted.some((b) => b.type !== "heading" && b.type !== "paragraph")
  )
    return;
  const blocks = msg.blocks.slice();
  blocks.splice(i, remove, ...inserted);
  const stats = { ...previous.stats };
  function adjust(items: Block[], sign: number) {
    if (!items.length) return;
    const part = computeStats([{ ...msg, blocks: items }]);
    stats.charCount += sign * (part.charCount + 2);
    stats.wordCount += sign * part.wordCount;
    stats.headingCount += sign * part.headingCount;
    stats.blockCount += sign * part.blockCount;
  }
  adjust(msg.blocks.slice(i, i + remove), -1);
  adjust(inserted, 1);
  const message = { ...msg, blocks };
  const messages = [message];
  const pairs = new Map<object, object>([[message, msg]]);
  const t = performance.now();
  const conversation: Conversation = {
    ...previous,
    messages,
    title: deriveTitle(messages),
    stats,
    source: {
      ...previous.source,
      raw: { html: "", text: value },
      textChars: value.length,
      adapter: "markdown",
    },
    diagnostics: previous.diagnostics.filter((d) => d.code === "markdown-detected"),
  };
  const end = performance.now();
  return {
    result: {
      conversation,
      timings: { detectMs: 0, parseMs: t - start, normalizeMs: end - t, totalMs: end - start },
    },
    patch: { start: i, remove, inserted },
    pairs,
  };
}
