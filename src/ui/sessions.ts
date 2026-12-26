import { restoredSession } from "../core/evidence";
import { buildConversation } from "../core/conversation";
import { LIMITS } from "../core/limits";
import { conversationToPlainText } from "../core/ir";
import { buildConversationExport, parseConversationJson, type ConversationExport } from "../core/serialize/toJson";
import type { Conversation, ParseResult, SourceFormat } from "../core/types";

const namespace=import.meta.env.BASE_URL==="/chat-exportable-beta/"?"chat-exportable-beta":"chat-exportable";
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

function isSavedSession(value: unknown): value is SavedSession {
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

export function loadSessions(): SavedSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSavedSession).slice(0, LIMITS.maxLocalSessions);
  } catch {
    return [];
  }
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
  const existing = loadSessions();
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

  let sessions = [candidate, ...existing];
  let dropped = 0;
  while (sessions.length > LIMITS.maxLocalSessions) {
    sessions.pop();
    dropped += 1;
  }
  let result = persistSessions(sessions);
  while (!result.ok && sessions.length > 1) {
    sessions = sessions.slice(0, -1);
    dropped += 1;
    result = persistSessions(sessions);
  }
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, session: candidate, sessions, dropped };
}

export function deleteSession(id: string): SavedSession[] {
  const sessions = loadSessions().filter((session) => session.id !== id);
  persistSessions(sessions);
  return sessions;
}

export function deleteAllSessions(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage disabled
  }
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
