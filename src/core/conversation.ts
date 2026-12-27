import {reconstructBlocks,scheduler,publishLog, type Options} from "./reconstruction"
import { perceive } from "./perception";
import { plainFlows } from "./layout";
import { restoreIdentity } from "./identity";
import { parseChatGptHtml, parseGenericHtml, parseExplicitTurns } from "./adapters/chatgpt";
import { attachEvidence, sourceIndex } from "./evidence";
import { explicitTurns } from "./adapters/contract";
import { createHtmlState, parseHtmlDocument } from "./adapters/html";
import { createMarkdownContext, markdownToBlocks } from "./adapters/markdown";
import { plainTextToBlocks, hasPlainRoleMarkers, parsePlainDialogue } from "./adapters/plain";
import type { ParsedMessage } from "./adapters/types";
import { detectFormat, hasMarkdownSignals } from "./detect";
import { DiagnosticsCollector } from "./diagnostics";
import { blocksToPlainText, computeStats, deriveTitle } from "./ir";
import { InputLimitError, LIMITS } from "./limits";
import { recoverInteractions } from "./interaction/recover";
import { recoverMath } from "./mathRecovery";
import { recover } from "./recovery";
import { normalizeMessages } from "./normalize";
import { parseConversationJson, type ConversationExport } from "./serialize/toJson";
import type {
  Conversation,
  ParseResult,
  ParseTimings,
  RawClipboardInput,
  SourceFormat,
} from "./types";

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseMarkdownMessage(text: string, diagnostics: DiagnosticsCollector): ParsedMessage[] {
  diagnostics.info("markdown-detected", "Markdown syntax signals found; parsed as Markdown.");
  const htmlState = createHtmlState(diagnostics, document);
  const blocks = markdownToBlocks(text, createMarkdownContext(diagnostics, htmlState));
  return blocks.length ? [{ role: "unknown", blocks }] : [];
}

function parseTextContent(text: string, diagnostics: DiagnosticsCollector): ParsedMessage[] {
  if (hasPlainRoleMarkers(text)) {
    return parsePlainDialogue(text, diagnostics, { literalWhenNoMarkers: true });
  }
  if (hasMarkdownSignals(text)) {
    return parseMarkdownMessage(text, diagnostics);
  }
  return parsePlainDialogue(text, diagnostics, { literalWhenNoMarkers: true });
}

function tryParseJsonImport(text: string): ConversationExport | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") || !trimmed.includes("chat-exportable/conversation")) return null;
  try {
    return parseConversationJson(trimmed);
  } catch (error) {
    if (error instanceof InputLimitError) throw error;
    if (trimmed.includes('"interaction"'))
      throw new InputLimitError(
        "interaction-rejected",
        "Invalid interaction JSON / 交互模型校验失败",
      );
    if (/"format"\s*:\s*"chat-exportable\/conversation"/.test(trimmed))
      throw new InputLimitError(
        "json-invalid",
        "Invalid document or unsupported schema / 文档无效或版本未知",
      );
    return null;
  }
}

export function buildConversation(
  input: RawClipboardInput,
  options: { restoreMetadata?:boolean; sourceDoc?:import("./acquisition").SourceDocument; kind?:import("./acquisition").InputKind; recoverLayout?: boolean; productTrial?: boolean; reconstruction?:Options|false } = {},
): ParseResult {
  const html = typeof input.html === "string" ? input.html : "";
  const text = typeof input.text === "string" ? input.text : "";

  const t0 = now();
  if (!html.trim() && !text.trim()) {
    throw new InputLimitError("empty-input", "Clipboard contains no readable text or HTML.");
  }
  if (html.length > LIMITS.maxHtmlChars) {
    throw new InputLimitError(
      "input-too-large",
      `Clipboard HTML exceeds the ${LIMITS.maxHtmlChars.toLocaleString("en-US")} character limit.`,
    );
  }
  if (text.length > LIMITS.maxJsonChars) throw new InputLimitError("input-too-large","JSON character limit");
  const forced=options.kind;
  const jsonImport = !options.sourceDoc && (!forced||forced==="auto"||forced==="json") && !html.trim() ? tryParseJsonImport(text) : null;
  if (!jsonImport && text.length > LIMITS.maxTextChars) {
    throw new InputLimitError(
      "input-too-large",
      `Clipboard text exceeds the ${LIMITS.maxTextChars.toLocaleString("en-US")} character limit.`,
    );
  }

  if (jsonImport) {
    const t1 = now();
    const diagnostics = new DiagnosticsCollector();
    diagnostics.info(
      "json-imported",
      "Detected a chat-exportable conversation JSON export; validated and normalized it.",
    );
    const parsed: ParsedMessage[] = jsonImport.conversation.messages.map((message) => ({
      role: message.role,
      ...(message.roleLabel ? { roleLabel: message.roleLabel } : {}),
      blocks: message.blocks,
    }));
    const messages = normalizeMessages(parsed, diagnostics);
    messages.forEach((m,i)=>{ if(jsonImport.conversation.messages[i]?.collapsed) m.collapsed=true; });
    const stats = computeStats(messages);
    const title = jsonImport.conversation.title.trim() || deriveTitle(messages);
    const t2 = now();
    const previous = jsonImport.conversation.diagnostics.filter(d => d.code !== "json-imported");
    const conversation: Conversation = {
      irVersion: 1,
      title,
      ...(jsonImport.conversation.lineage?{lineage:jsonImport.conversation.lineage}:{}),
      source: {
        format: "conversation-json",
        adapter: options.restoreMetadata ? jsonImport.conversation.source.adapter : "conversation-json",
        hasHtml: false,
        hasText: true,
        htmlChars: 0,
        textChars: text.length,
        extractedAt: jsonImport.exportedAt || jsonImport.conversation.createdAt,
        raw: Object.freeze({ html: "", text }),
      },
      messages,
      stats,
      diagnostics: [...previous, ...diagnostics.list()],
      createdAt: jsonImport.conversation.createdAt,
    };
    attachEvidence(conversation, sourceIndex(conversation.source.raw));
    if (jsonImport.conversation.identity)
      try {
        restoreIdentity(conversation, jsonImport.conversation.identity);
      } catch (error) {
        if (!(error instanceof InputLimitError) || error.code !== "identity-shape") throw error;
        diagnostics.warn("identity-reset", "Normalization changed structure / 规范化后旧映射失效");
        conversation.diagnostics = [...previous, ...diagnostics.list()];
      }
    return {
      conversation,
      timings: {
        detectMs: roundMs(t1 - t0),
        parseMs: roundMs(t1 - t0),
        normalizeMs: roundMs(t2 - t1),
        totalMs: roundMs(t2 - t0),
      },
    };
  }

  const detection = options.sourceDoc ? {format:"conversation-json" as const,adapter:"platform-json"} :
    forced==="plain"||forced==="markdown"? {format:forced,adapter:forced} :
    forced==="html"?{format:"html-generic" as const,adapter:"generic-html"}:detectFormat({ html, text });
  const dom = html ? parseHtmlDocument(html) : undefined;
  const elements = new Map<number, Element>();
  const evidence = sourceIndex({ html, text }, dom, elements);
  const t1 = now();
  const diagnostics = new DiagnosticsCollector();
  if (evidence.truncated)
    diagnostics.warn("source-truncated", "Evidence index limited / 证据索引达到上限");
  if (/[^\P{Cc}\t\n\r]/u.test(html || text)) {
    diagnostics.warn(
      "control-characters",
      "输入含控制字符，浏览器解析或规范化可能删除或替换这些字符。",
    );
  }
  let parsed: ParsedMessage[] = [];

  if(options.sourceDoc){
    parsed=options.sourceDoc.turns.map(turn=>({role:turn.role,blocks:parseMarkdownMessage(turn.text,diagnostics).flatMap(m=>m.blocks)}));
  }else if(forced==="plain"){
    parsed=[{role:"unknown",blocks:plainTextToBlocks(text)}];
  }else if (detection.format === "html-chatgpt") {
    parsed = parseChatGptHtml(html, diagnostics, dom);
    if (!parsed.length && text.trim()) {
      diagnostics.warn(
        "html-fallback-to-text",
        "HTML contained no usable content; fell back to plain text.",
      );
      parsed = parseTextContent(text, diagnostics);
    }
  } else if (detection.format === "html-generic") {
    const turns = evidence.truncated ? [] : explicitTurns(evidence.nodes);
    if (dom && turns.length)
      parsed = parseExplicitTurns(
        dom,
        diagnostics,
        turns.map((t) => ({ role: t.role, root: elements.get(t.id) as Element })),
      );
    if (!parsed.length) parsed = parseGenericHtml(html, diagnostics, dom);
    if (!parsed.length && text.trim()) {
      diagnostics.warn(
        "html-fallback-to-text",
        "HTML contained no usable content; fell back to plain text.",
      );
      parsed = parseTextContent(text, diagnostics);
    }
  } else if (detection.format === "markdown") {
    parsed = parseMarkdownMessage(text, diagnostics);
  } else {
    parsed = parseTextContent(text, diagnostics);
  }
  if(html && text.trim() && detection.format.startsWith("html") && parsed.length){
    const visible=parsed.map(m=>blocksToPlainText(m.blocks)).join("\n").trim();
    const plain=text.replace(/\r\n?/g,"\n").trim();
    if(visible.replace(/\s+/g," ")!==plain.replace(/\s+/g," ")){
      diagnostics.info("dual-source-difference","HTML and text differ / 两种来源有差异，请核对原文");
      if(visible.length>=8 && plain.startsWith(visible+"\n\n") && plain.lastIndexOf(visible)===0){
        parsed.push({role:"unknown",blocks:plainTextToBlocks(plain.slice(visible.length))});
        diagnostics.warn("dual-source-tail","Unattributed text after matching HTML / 保留匹配正文后的纯文本，归属未知");
      }
    }
  }
  perceive(parsed, diagnostics);
  const source = html || text;
  const candidates =
    source.includes("ce-model") ||
    source.includes("ce-interaction") ||
    source.includes("range ") ||
    source.includes("number ") ||
    source.includes("\\le") ||
    source.includes("<=") ||
    source.includes("≤") ||
    Boolean(html && /<input\b|role\s*=\s*["']?slider/i.test(html));
  const mathCandidates =
    html &&
    detection.format.startsWith("html") &&
    (html.includes("\\") || html.includes("$") || text.includes("\\"));
  const session=scheduler(options.reconstruction||{})
  for (const item of parsed) {
    if (mathCandidates)
      item.blocks = recoverMath(item.blocks, parsed.length === 1 ? text : "", diagnostics);
    if (candidates) item.blocks = recoverInteractions(item.blocks, diagnostics, options.productTrial === true);
  }
  if (options.recoverLayout !== false) {
    if (options.reconstruction !== false) {
      const staged = new DiagnosticsCollector();
      const plans = parsed.map((item,message) => session.interrupted ? item.blocks :
        reconstructBlocks(item.blocks,staged,session,message));
      if (session.interrupted) {
        session.rollback();
        diagnostics.warn("reconstruction-interrupted","Reconstruction interrupted. No proposals applied / 重建中断，未应用候选");
      } else {
        diagnostics.merge(staged.list());
        parsed.forEach((item,i)=>{item.blocks=plans[i];});
      }
    }
    for (const item of parsed) {
      if (!html && /[↓↑←→↔↕⇣⇢⇒⇓]/.test(text)) item.blocks = plainFlows(item.blocks, diagnostics);
      item.blocks = recover(item.blocks, diagnostics);
    }
  }
  const t2 = now();

  const messages = normalizeMessages(parsed, diagnostics);
  const stats = computeStats(messages);
  const title = options.sourceDoc?.title.trim() || deriveTitle(messages);
  const createdAt = new Date().toISOString();
  const t3 = now();

  const timings: ParseTimings = {
    detectMs: roundMs(t1 - t0),
    parseMs: roundMs(t2 - t1),
    normalizeMs: roundMs(t3 - t2),
    totalMs: roundMs(t3 - t0),
  };

  const format: SourceFormat = detection.format;
  const conversation: Conversation = {
    irVersion: 1,
    title,
    source: {
      format,
      adapter: detection.adapter,
      hasHtml: html.trim().length > 0,
      hasText: text.trim().length > 0,
      htmlChars: html.length,
      textChars: text.length,
      extractedAt: createdAt,
      raw: Object.freeze({ html, text }),
    },
    messages,
    stats,
    diagnostics: diagnostics.list(),
    createdAt,
  };

  publishLog(conversation,session);
  attachEvidence(conversation, evidence);
  return { conversation, timings };
}
