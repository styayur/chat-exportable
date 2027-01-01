import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { LIMITS } from "../core/limits";
import { normalizeLang, sanitizeHighlightHtml } from "../core/sanitize";

type LanguageModule = { default: unknown };

const LANGUAGE_LOADERS: Record<string, () => Promise<LanguageModule>> = {
  javascript: () => import("shiki/langs/javascript.mjs") as Promise<LanguageModule>,
  typescript: () => import("shiki/langs/typescript.mjs") as Promise<LanguageModule>,
  jsx: () => import("shiki/langs/jsx.mjs") as Promise<LanguageModule>,
  tsx: () => import("shiki/langs/tsx.mjs") as Promise<LanguageModule>,
  python: () => import("shiki/langs/python.mjs") as Promise<LanguageModule>,
  bash: () => import("shiki/langs/bash.mjs") as Promise<LanguageModule>,
  json: () => import("shiki/langs/json.mjs") as Promise<LanguageModule>,
  html: () => import("shiki/langs/html.mjs") as Promise<LanguageModule>,
  css: () => import("shiki/langs/css.mjs") as Promise<LanguageModule>,
  scss: () => import("shiki/langs/scss.mjs") as Promise<LanguageModule>,
  markdown: () => import("shiki/langs/markdown.mjs") as Promise<LanguageModule>,
  sql: () => import("shiki/langs/sql.mjs") as Promise<LanguageModule>,
  java: () => import("shiki/langs/java.mjs") as Promise<LanguageModule>,
  c: () => import("shiki/langs/c.mjs") as Promise<LanguageModule>,
  cpp: () => import("shiki/langs/cpp.mjs") as Promise<LanguageModule>,
  rust: () => import("shiki/langs/rust.mjs") as Promise<LanguageModule>,
  go: () => import("shiki/langs/go.mjs") as Promise<LanguageModule>,
  yaml: () => import("shiki/langs/yaml.mjs") as Promise<LanguageModule>,
  diff: () => import("shiki/langs/diff.mjs") as Promise<LanguageModule>,
  latex: () => import("shiki/langs/latex.mjs") as Promise<LanguageModule>,
  xml: () => import("shiki/langs/xml.mjs") as Promise<LanguageModule>,
  powershell: () => import("shiki/langs/powershell.mjs") as Promise<LanguageModule>,
  kotlin: () => import("shiki/langs/kotlin.mjs") as Promise<LanguageModule>,
  csharp: () => import("shiki/langs/csharp.mjs") as Promise<LanguageModule>,
  ruby: () => import("shiki/langs/ruby.mjs") as Promise<LanguageModule>,
  php: () => import("shiki/langs/php.mjs") as Promise<LanguageModule>,
  swift: () => import("shiki/langs/swift.mjs") as Promise<LanguageModule>,
  toml: () => import("shiki/langs/toml.mjs") as Promise<LanguageModule>,
  dockerfile: () => import("shiki/langs/dockerfile.mjs") as Promise<LanguageModule>,
  lua: () => import("shiki/langs/lua.mjs") as Promise<LanguageModule>,
  graphql: () => import("shiki/langs/graphql.mjs") as Promise<LanguageModule>,
  ini: () => import("shiki/langs/ini.mjs") as Promise<LanguageModule>,
};

const EXTRA_ALIASES: Record<string, string> = {
  docker: "dockerfile",
  gql: "graphql",
  sass: "scss",
  less: "css",
};

export interface Highlighter {
  highlight(code: string, lang: string): string | null;
  prepare(lang: string): Promise<boolean>;
  supports(lang: string): boolean;
}

export function resolveHighlightLang(raw: string | undefined | null): string | null {
  const normalized = normalizeLang(raw);
  if (!normalized) return null;
  const mapped = EXTRA_ALIASES[normalized] ?? normalized;
  return Object.hasOwn(LANGUAGE_LOADERS, mapped) ? mapped : null;
}

class ShikiHighlighter implements Highlighter {
  private readonly core: HighlighterCore;
  private readonly loading = new Map<string, Promise<boolean>>();

  constructor(core: HighlighterCore) {
    this.core = core;
  }

  supports(lang: string): boolean {
    return resolveHighlightLang(lang) !== null;
  }

  async prepare(lang: string): Promise<boolean> {
    const resolved = resolveHighlightLang(lang);
    if (!resolved) return false;
    if (this.core.getLoadedLanguages().includes(resolved)) return true;
    let pending = this.loading.get(resolved);
    if (!pending) {
      const loader = LANGUAGE_LOADERS[resolved];
      pending = loader()
        .then((mod) => this.core.loadLanguage(mod.default as never))
        .then(() => {
          // Compile the TypeScript scanners before Shiki starts timing the first pasted line.
          // Keep the default per-line budget for both this fixed sample and user code.
          if (resolved === "typescript" || resolved === "tsx") {
            this.core.codeToTokensBase("const value: number = 0;", {
              lang: resolved,
              theme: "github-light-high-contrast",
            });
          }
          return true;
        })
        .catch(() => false);
      this.loading.set(resolved, pending);
    }
    return pending;
  }

  highlight(code: string, lang: string): string | null {
    const resolved = resolveHighlightLang(lang);
    if (!resolved) return null;
    if (code.length > LIMITS.maxHighlightBlockChars) return null;
    try {
      const html = this.core.codeToHtml(code, {
        lang: resolved,
        themes: { light: "github-light-high-contrast", dark: "github-dark" },
        defaultColor: false,
      });
      const clean = sanitizeHighlightHtml(html);
      return clean && clean.includes("<pre") ? clean : null;
    } catch {
      return null;
    }
  }
}

let highlighterPromise: Promise<Highlighter> | null = null;

export function getHighlighter(): Promise<Highlighter> {
  if (highlighterPromise) return highlighterPromise;
  const created = createHighlighterCore({
    themes: [import("shiki/themes/github-light-high-contrast.mjs"), import("shiki/themes/github-dark.mjs")],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
    warnings: false,
  }).then((core) => new ShikiHighlighter(core));
  highlighterPromise = created;
  created.catch(() => {
    if (highlighterPromise === created) highlighterPromise = null;
  });
  return created;
}

export function resetHighlighterForTests(): void {
  highlighterPromise = null;
}
