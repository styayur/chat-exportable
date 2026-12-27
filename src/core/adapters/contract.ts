import type { Role } from "../types";
import type { SourceNode } from "../evidence";

export interface AdapterContract {
  name: string;
  input: "html" | "text" | "json";
  evidence: string;
  boundaries: string;
  citations: string;
  math: string;
  interaction: string;
  limits: string;
}

const structured = {
  input: "html",
  citations: "visible anchors and source labels",
  math: "explicit TeX or fallback",
  interaction: "visible controls or explicit model",
} as const;

export const adapters: AdapterContract[] = [
  {
    ...structured,
    name: "chatgpt-html",
    evidence: "data-message-author-role / conversation-turn",
    boundaries: "top-level roles or turns",
    limits: "markdown class alone is ambiguous",
  },
  {
    ...structured,
    name: "generic-html",
    evidence: "structural elements",
    boundaries: "one document",
    limits: "no inferred roles",
  },
  ...["Claude", "Gemini", "DeepSeek", "Perplexity"].map((name) => ({
    ...structured,
    name,
    evidence: "explicit data-role, data-author or query/response tags",
    boundaries: "complete sibling turns only",
    limits: "experimental structural hints, no vendor attribution",
  })),
  {
    name: "markdown",
    input: "text",
    evidence: "Markdown syntax",
    boundaries: "role lines outside fences",
    citations: "links and labels",
    math: "TeX",
    interaction: "declarations and fences",
    limits: "no hidden state",
  },
  {
    name: "plain-text",
    input: "text",
    evidence: "fallback",
    boundaries: "explicit role markers",
    citations: "labels",
    math: "literal or TeX",
    interaction: "explicit declarations",
    limits: "no DOM",
  },
  {
    name: "conversation-json",
    input: "json",
    evidence: "format and schema",
    boundaries: "messages",
    citations: "validated links",
    math: "typed",
    interaction: "validated models",
    limits: "schemas 1–4",
  },
];

// No vendor detection from a CSS class. Mixed or incomplete surfaces use the
// entire generic body, including otherwise unclaimed introductory/trailing text.
export function explicitTurns(nodes: SourceNode[]) {
  const roles = new Map<string, Role>([
    ["user", "user"],
    ["assistant", "assistant"],
    ["human", "user"],
    ["model", "assistant"],
  ]);
  const result: { id: number; role: Role }[] = [];
  const owners = new Set<number>();
  for (const n of nodes) {
    if (n.tag === "line") continue;
    if (n.parent !== undefined && owners.has(n.parent)) {
      owners.add(n.id);
      continue;
    }
    const names = [
      n.attributes["data-role"],
      n.attributes["data-author"],
      n.tag === "user-query" ? "user" : n.tag === "model-response" ? "assistant" : undefined,
    ].filter((v): v is string => !!v);
    if (names.length) {
      const role = roles.get(names[0]);
      if (!role || names.some((s) => roles.get(s) !== role)) return [];
      result.push({ id: n.id, role });
      owners.add(n.id);
    } else if (n.text?.trim() || !["div", "section", "main", "article", "#text"].includes(n.tag))
      return [];
  }
  return result;
}
