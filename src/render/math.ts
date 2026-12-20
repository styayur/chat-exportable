import katex from "katex";
import { LIMITS } from "../core/limits";
import { sanitizeMathHtml } from "../core/sanitize";

export type MathRenderResult = { ok: true; html: string } | { ok: false; error: string };

const cache = new Map<string, MathRenderResult>();
const MAX_CACHE_ENTRIES = 600;

export function renderMathToHtml(tex: string, displayMode: boolean): MathRenderResult {
  const source = tex.trim();
  if (!source) return { ok: false, error: "Empty formula" };
  if (source.length > LIMITS.maxMathChars) return { ok: false, error: "Formula is too long" };
  const key = `${displayMode ? "D" : "I"}:${source}`;
  const cached = cache.get(key);
  if (cached) return cached;

  let result: MathRenderResult;
  try {
    const raw = katex.renderToString(source, {
      displayMode,
      throwOnError: true,
      strict: "ignore",
      trust: false,
      output: "htmlAndMathml",
      maxExpand: 1000,
      maxSize: 40,
    });
    const html = sanitizeMathHtml(raw);
    if (!html || !html.includes("katex")) {
      result = { ok: false, error: "Rendered formula was rejected by the sanitizer" };
    } else {
      result = { ok: true, html };
    }
  } catch (error) {
    result = { ok: false, error: (error as Error).message || "KaTeX render error" };
  }

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, result);
  return result;
}

export function clearMathCache(): void {
  cache.clear();
}
