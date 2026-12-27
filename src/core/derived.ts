import { LIMITS } from "./limits";
import { computeStats } from "./ir";
import { restoredSession } from "./evidence";
import type { Conversation, Message } from "./types";

export function derived(doc: Conversation, parts: Message[], title: string): Conversation {
  const messages = parts.map((m, i) => ({ ...m, id: "m" + (i + 1) }));
  if (!messages.length || messages.length > LIMITS.maxMessages) throw Error("Message count limit");
  const result: Conversation = {
    ...doc,
    title,
    messages,
    diagnostics: [],
    stats: computeStats(messages),
    lineage: undefined,
    source: {
      ...doc.source,
      format: "conversation-json",
      adapter: "derived",
      raw: { html: "", text: "" },
      hasHtml: false,
      hasText: false,
      htmlChars: 0,
      textChars: 0,
    },
  };
  if (result.stats.blockCount > LIMITS.maxBlocks) throw Error("Document limit");
  restoredSession(result);
  return result;
}
