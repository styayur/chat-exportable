import { group } from "../recovery";
import type { DiagnosticsCollector } from "../diagnostics";
import type { Role } from "../types";
import {
  blocksFromHtmlElement,
  createHtmlState,
  expandPreWrappedText,
  hasHiddenMarker,
  parseHtmlDocument,
} from "./html";
import type { ParsedMessage } from "./types";

const ROLE_NODE_SELECTOR = "[data-message-author-role]";
const TURN_SELECTOR =
  'article[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"]';

export function hasChatGptMarkers(html: string): boolean {
  return (
    /\bdata-(?:dil-response|user-message-bubble|chatgpt-assistant-response)\b/i.test(html) ||
    /data-message-author-role\s*=/i.test(html) ||
    /data-message-id\s*=/i.test(html) ||
    /data-testid\s*=\s*["'][^"']*(?:conversation-turn|user-message)/i.test(html) ||
    /class\s*=\s*["'][^"']*\bmarkdown\b/i.test(html)
  );
}

function mapRole(raw: string): Role {
  const value = raw.trim().toLowerCase();
  if (value === "user" || value === "assistant" || value === "system" || value === "tool") {
    return value;
  }
  if (value === "function") return "tool";
  return "unknown";
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function topmost(elements: Element[]): Element[] {
  const candidates = new Set(elements);
  return elements.filter((el) => {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (candidates.has(parent)) return false;
    }
    return true;
  });
}

function visibleRoot(el: Element) {
  if (el.closest("script,style,template,iframe,object,embed,svg")) return false;
  for (let p: Element | null = el; p; p = p.parentElement) {
    if (hasHiddenMarker(p)) return false;
  }
  return true;
}
function roleNodes(doc: Document): Element[] {
  const all = Array.from(doc.querySelectorAll(ROLE_NODE_SELECTOR));
  return topmost(all.filter(visibleRoot)).filter((el) => {
    const parent = el.parentElement;
    return !parent || !parent.closest(ROLE_NODE_SELECTOR);
  });
}

function turnNodes(doc: Document): Element[] {
  const all = Array.from(doc.querySelectorAll(TURN_SELECTOR)).filter(visibleRoot);
  return topmost(all).filter((el) => {
    const parent = el.parentElement;
    return !parent || !parent.closest(TURN_SELECTOR);
  });
}

function richRoot(el: Element) {
  if (el.matches("[data-layout],[data-d-component],[data-card],.card,.grid")) return el;
  const markdown = el.querySelectorAll(".markdown");
  if (markdown.length !== 1 || !visibleRoot(markdown[0])) return el;
  const extra = el.querySelectorAll(
    "p,h1,h2,h3,h4,h5,h6,ul,ol,dl,blockquote,pre,form,fieldset,[role=tablist],[role=radiogroup],input[type=radio],input[type=number],input[type=range],[role=slider],progress,meter,[role=progressbar],[data-layout],[data-d-component],[data-w-component],[data-card],figure,svg,img,table,details,cite,.card,.grid,[style*=grid],[style*=flex],[style*=border]",
  );
  return Array.from(extra).some((n) => !markdown[0].contains(n)) ? el : markdown[0];
}

function contentRootForRole(role: Role, el: Element): Element {
  if (role === "assistant" || role === "system" || role === "tool") {
    return richRoot(el);
  }
  return el;
}

function detectTurnRole(turn: Element): { role: Role; root: Element } {
  const userMessage = turn.querySelector('[data-testid="user-message"]');
  if (userMessage && visibleRoot(userMessage)) return { role: "user", root: userMessage };
  const turnAttr = (turn.getAttribute("data-turn") ?? "").trim().toLowerCase();
  if (turnAttr === "user") return { role: "user", root: turn };
  if (turnAttr === "assistant") {
    return { role: "assistant", root: richRoot(turn) };
  }
  const labels = Array.from(turn.querySelectorAll("h1,h2,h3,h4,h5,h6,.sr-only"))
    .map((node) => normalizeText(node.textContent))
    .filter(Boolean);
  for (const label of labels) {
    if (/^(?:you said|你说)\s*[:：]?/i.test(label)) return { role: "user", root: turn };
    if (/^(?:chatgpt said|chatgpt\s*说)\s*[:：]?/i.test(label)) {
      return { role: "assistant", root: richRoot(turn) };
    }
  }
  const markdown = turn.querySelector(".markdown");
  if (markdown) return { role: "assistant", root: richRoot(turn) };
  return { role: "unknown", root: turn };
}

export function parseChatGptHtml(
  html: string,
  diagnostics: DiagnosticsCollector,
  doc = parseHtmlDocument(html),
): ParsedMessage[] {
  expandPreWrappedText(doc.body, doc);
  const state = createHtmlState(diagnostics, doc);
  const out: ParsedMessage[] = [];

  // Saved pages can contain inactive tabs and dozens of shell wrappers.
  // Start at the visible message boundaries before the content depth budget.
  const saved = topmost(
    Array.from(
      doc.querySelectorAll(
        "[data-user-message-bubble],[data-chatgpt-assistant-response],[data-dil-response]",
      ),
    ).filter(visibleRoot),
  );
  const explicitRoles = roleNodes(doc);
  if (saved.length && !explicitRoles.length) {
    diagnostics.info("chatgpt-response", "已按可见消息正文解析 / Visible response boundaries");
    for (const root of saved) {
      const user = root.hasAttribute("data-user-message-bubble");
      const body = user ? root : (root.querySelector("[data-response-body]") ?? root);
      const parts = Array.from(body.querySelectorAll("[data-dil-response]")).filter(visibleRoot);
      const content =
        parts.length === 1 && body.textContent?.trim() === parts[0].textContent?.trim()
          ? parts[0]
          : body;
      if (!visibleRoot(content)) continue;
      const blocks = blocksFromHtmlElement(content, state, 0);
      if (blocks.length) out.push({ role: user ? "user" : "assistant", blocks });
    }
    if (out.length) return out;
  }
  if (explicitRoles.length) {
    diagnostics.info("chatgpt-structure", "已按消息角色标记识别对话结构。");
    for (const el of explicitRoles) {
      const rawRole = el.getAttribute("data-message-author-role") ?? "";
      const role = mapRole(rawRole);
      const root = contentRootForRole(role, el);
      const blocks = blocksFromHtmlElement(root, state, 0);
      if (!blocks.length) {
        const missing = "消息有角色标记，但未提供可显示的内容。";
        diagnostics.warn("empty-message", missing);
        blocks.push(group("snapshot", [], "explicit-role", "data-message-author-role", missing));
      }
      out.push({
        role,
        ...(role === "unknown" && rawRole.trim() ? { roleLabel: rawRole.trim() } : {}),
        blocks,
      });
    }
  }

  if (!out.length) {
    const turns = turnNodes(doc);
    if (turns.length) {
      diagnostics.info("chatgpt-turns", "已按对话轮次节点识别消息顺序与角色。");
      for (const turn of turns) {
        const { role, root } = detectTurnRole(turn);
        const blocks = blocksFromHtmlElement(root, state, 0);
        if (!blocks.length) continue;
        out.push({ role, blocks });
      }
    }
  }

  if (!out.length) {
    const candidates = topmost(
      Array.from(doc.querySelectorAll('.markdown, [data-testid="user-message"]')).filter(
        visibleRoot,
      ),
    );
    if (candidates.length) {
      diagnostics.info("chatgpt-markdown", "已按 Markdown 内容块识别单条或多条回复。");
      for (const el of candidates) {
        const role: Role = el.matches('[data-testid="user-message"]') ? "user" : "assistant";
        const blocks = blocksFromHtmlElement(el, state, 0);
        if (!blocks.length) continue;
        out.push({ role, blocks });
      }
    }
  }

  if (!out.length) {
    const blocks = blocksFromHtmlElement(doc.body, state, 0);
    if (blocks.length) {
      diagnostics.warn(
        "chatgpt-fallback",
        "未找到明确的角色标记，已按普通 HTML 保留内容，不推断角色。",
      );
      out.push({ role: "unknown", blocks });
    }
  }
  return out;
}

export function parseExplicitTurns(
  doc: Document,
  diagnostics: DiagnosticsCollector,
  turns: { root: Element; role: Role }[],
): ParsedMessage[] {
  const state = createHtmlState(diagnostics, doc);
  if (!turns.every((t) => visibleRoot(t.root))) return [];
  const result = turns.map(({ root, role }) => ({
    role,
    blocks: blocksFromHtmlElement(root, state, 0),
  }));
  if (result.some((t) => !t.blocks.length)) return [];
  diagnostics.info("explicit-turns", "Explicit message boundaries / 按显式角色划分消息");
  return result;
}

export function parseGenericHtml(
  html: string,
  diagnostics: DiagnosticsCollector,
  doc = parseHtmlDocument(html),
): ParsedMessage[] {
  expandPreWrappedText(doc.body, doc);
  const state = createHtmlState(diagnostics, doc);
  // Only treat stamped archive chrome as generated; never match prose.
  const archived = Array.from(
    doc.querySelectorAll(
      ".ce-export-doc > .ce-export-content > section.ce-message[data-ce-message]",
    ),
  );
  if (archived.length) {
    const messages: ParsedMessage[] = [];
    for (const section of archived.filter(visibleRoot)) {
      const root = section.querySelector(":scope > .ce-message-body");
      if (!root) continue;
      const role = mapRole(
        Array.from(section.classList)
          .find((c) => /^ce-message--(user|assistant|tool|system)$/.test(c))
          ?.slice(12) ?? "",
      );
      const blocks = blocksFromHtmlElement(root, state, 0);
      if (blocks.length) messages.push({ role, blocks });
    }
    if (messages.length) return messages;
  }
  const blocks = blocksFromHtmlElement(doc.body, state, 0);
  return blocks.length ? [{ role: "unknown", blocks }] : [];
}
