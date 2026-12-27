import { restoredSession } from "../core/evidence";
import { buildConversation } from "../core/conversation";
import { LIMITS } from "../core/limits";
import { conversationToPlainText } from "../core/ir";
import { buildConversationExport, parseConversationJson, type ConversationExport } from "../core/serialize/toJson";
import type { Conversation, ParseResult, SourceFormat } from "../core/types";

export const namespace=import.meta.env.BASE_URL==="/chat-exportable-beta/"?"chat-exportable-beta":"chat-exportable";
const STORAGE_KEY = namespace+":sessions:v1";

export interface SavedSession {
  id: string;
  savedAt: string;
  title: string;
  format: SourceFormat;
  messageCount: number;
  ir: ConversationExport;
  rawText?: string;
}

export function storageAvailable(): boolean {
  try {
    const probe = namespace+":probe";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export function isSavedSession(value: unknown): value is SavedSession {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.savedAt === "string" &&
    typeof item.title === "string" &&
    typeof item.format === "string" &&
    typeof item.messageCount === "number" &&
    typeof item.ir === "object" &&
    item.ir !== null
  );
}

export function legacySessions(): SavedSession[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isSavedSession)) throw new Error("Invalid local records");
  return parsed;
}

export function loadSessions(): SavedSession[] {
  try {return legacySessions()} catch {return []}
}

type PersistResult = { ok: true } | { ok: false; reason: "quota" | "storage" };

function persistSessions(sessions: SavedSession[]): PersistResult {
  let serialized: string;
  try {
    serialized = JSON.stringify(sessions);
  } catch {
    return { ok: false, reason: "storage" };
  }
  if (serialized.length > LIMITS.maxLocalStorageChars) return { ok: false, reason: "quota" };
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
    return { ok: true };
  } catch {
    return { ok: false, reason: "quota" };
  }
}

export type SaveSessionResult =
  | { ok: true; session: SavedSession; sessions: SavedSession[]; dropped: number }
  | { ok: false; reason: "quota" | "storage" };

export function saveSession(conversation: Conversation): SaveSessionResult {
  if (!storageAvailable()) return { ok: false, reason: "storage" };
  const savedAt = new Date().toISOString();
  const ir = buildConversationExport(conversation, savedAt);
  let existing: SavedSession[];
  try { existing=legacySessions(); } catch { return {ok:false,reason:"storage"} }
  if(existing.length>=LIMITS.maxLocalSessions) return {ok:false, reason:"quota"};
  const base: SavedSession = {
    id: `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt,
    title: conversation.title.trim(),
    format: conversation.source.format,
    messageCount: conversation.messages.length,
    ir,
  };

  const rawText = conversation.source.raw.text;
  const withRaw: SavedSession = rawText
    ? { ...base, rawText: rawText.slice(0, LIMITS.maxTextChars) }
    : base;
  const irLength = JSON.stringify(ir).length;
  const candidate =
    rawText && irLength + rawText.length + 4096 <= LIMITS.maxLocalStorageChars ? withRaw : base;

  const sessions=[candidate,...existing];
  const result=persistSessions(sessions);
  return result.ok ? {ok:true,session:candidate,sessions,dropped:0} : result;
}

export function deleteSession(id: string): SavedSession[] {
  const sessions = legacySessions().filter((session) => session.id !== id);
  if(!persistSessions(sessions).ok) throw new Error("Delete failed");
  return sessions;
}

export function deleteAllSessions(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export type RestoreResult =
  | { ok: true; result: ParseResult; rawHtmlMissing: boolean }
  | { ok: false; reason: "invalid" };

export function restoreSession(session: SavedSession): RestoreResult {
  let exportedJson: string;
  try {
    const ir = parseConversationJson(JSON.stringify(session.ir));
    exportedJson = JSON.stringify(ir);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  try {
    const result = buildConversation({ html: "", text: exportedJson });
    const conversation = result.conversation;
    const rawText =
      session.rawText && session.rawText.trim().length > 0
        ? session.rawText
        : conversationToPlainText(conversation);
    conversation.source = {
      ...conversation.source,
      raw: Object.freeze({ html: "", text: rawText }),
    };
    restoredSession(conversation);
    return { ok: true, result, rawHtmlMissing: true };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export function formatSession(session: SavedSession, formatName: string, time: string): string {
  return `${formatName} · ${session.messageCount} · ${time}`;
}
