import { LIMITS } from "../core/limits";

export type MermaidResult = { ok: true; svg: string } | { ok: false; error: string };

type MermaidApi = {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, text: string) => Promise<{ svg: string }>;
};

let apiPromise: Promise<MermaidApi> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let sequence = 0;
const seenIds = new Map<string, number>();

const FONT_STACK =
  '"Segoe UI", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';

const BASE_CONFIG: Record<string, unknown> = {
  startOnLoad: false,
  securityLevel: "strict",
  theme: "base",
  deterministicIds: true,
  flowchart: { htmlLabels: false, useMaxWidth: true },
  sequence: { useMaxWidth: true },
  themeVariables: {
    fontFamily: FONT_STACK,
    fontSize: "14px",
    primaryColor: "#e2ebe5",
    primaryTextColor: "#243632",
    primaryBorderColor: "#315b50",
    secondaryColor: "#f1eee4",
    secondaryTextColor: "#243632",
    secondaryBorderColor: "#8f958c",
    tertiaryColor: "#f8faf6",
    tertiaryTextColor: "#243632",
    tertiaryBorderColor: "#c5cdc6",
    lineColor: "#556760",
    textColor: "#243632",
    noteBkgColor: "#f1eee4",
    noteTextColor: "#243632",
    noteBorderColor: "#c5cdc6",
    actorBkg: "#e2ebe5",
    actorBorder: "#315b50",
    actorTextColor: "#243632",
    signalColor: "#243632",
    labelBoxBkgColor: "#e2ebe5",
    labelBoxBorderColor: "#315b50",
    clusterBkg: "#f8faf6",
    clusterBorder: "#c5cdc6",
  },
};

async function loadMermaid(): Promise<MermaidApi> {
  if (!apiPromise) {
    apiPromise = import("mermaid")
      .then((mod) => {
        const api = (mod.default ?? mod) as unknown as MermaidApi;
        api.initialize(BASE_CONFIG);
        return api;
      })
      .catch((error) => {
        apiPromise = null;
        throw error;
      });
  }
  return apiPromise;
}

function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function nextId(code: string): string {
  const base = `ce-mermaid-${hashText(code)}`;
  const count = (seenIds.get(base) ?? 0) + 1;
  seenIds.set(base, count);
  sequence += 1;
  return count === 1 ? base : `${base}-${count}-${sequence}`;
}

export async function renderMermaidSvg(code: string): Promise<MermaidResult> {
  const source = code.trim();
  if (!source) return { ok: false, error: "Empty diagram source" };
  // Mermaid renders in a live document before output sanitization. Never allow
  // pasted config, external image declarations or CSS resource references.
  if (
    /%%\s*\{|^\s*---|@import|url\s*\(|<\s*(?:img|image|style|script|iframe)\b|\bimg\s*:|^\s*click\s/im.test(
      source,
    )
  ) {
    return {
      ok: false,
      error: "Diagram requires unsupported configuration or external resources.",
    };
  }
  if (source.length > LIMITS.maxMermaidChars) {
    return { ok: false, error: "Diagram source exceeds the size limit" };
  }

  const run = async (): Promise<MermaidResult> => {
    const api = await loadMermaid();
    const id = nextId(source);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Diagram rendering timed out")), 12000);
    });
    try {
      const result = await Promise.race([api.render(id, source), timeout]);
      if (!result || typeof result.svg !== "string" || !result.svg.trim()) {
        return { ok: false, error: "Diagram renderer returned no SVG" };
      }
      return { ok: true, svg: result.svg };
    } catch (error) {
      return { ok: false, error: (error as Error).message || "Diagram render error" };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  const pending = queue.then(run, run);
  queue = pending.catch(() => undefined);
  return pending;
}
