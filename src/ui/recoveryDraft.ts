import { transact } from "./database";
import { capturedInput, restoredSession, sourceIndex, attachEvidence } from "../core/evidence";
import { buildConversation } from "../core/conversation";
import { conversationToJson } from "../core/serialize/toJson";
import type { Conversation, RawInput } from "../core/types";
import type { DraftMode } from "../core/draft";

interface DraftRecord {
  id: string;
  title: string;
  time: number;
  base: string;
  raw: RawInput | null;
  mode: DraftMode;
  value: string;
  cursor: number;
}
export function recoveryDraft(
  restore: (doc: ReturnType<typeof buildConversation>, item: DraftRecord) => Promise<void>,
  fail: () => void,
) {
  const enable = document.querySelector<HTMLInputElement>("#keep-draft")!;
  const list = document.getElementById("recover-drafts")!;
  let id = crypto.randomUUID() as string;
  let timer = 0;
  let base: string | undefined;
  let generation = 0;
  let last: (() => void) | undefined;
  function flush() {
    window.clearTimeout(timer);
    const save = last;
    last = undefined;
    save?.();
  }
  async function refresh() {
    const keys = await transact<IDBValidKey[]>(["drafts"], "readonly", (tx, done) => {
      const r = tx.objectStore("drafts").getAllKeys();
      r.onsuccess = () => done(r.result);
    });
    list.replaceChildren();
    for (const key of keys) {
      const open = document.createElement("button"),
        remove = document.createElement("button");
      open.className = remove.className = "button button--quiet";
      open.textContent = "恢复草稿 / Recover " + String(key).slice(0, 6);
      remove.textContent = "删除草稿 / Delete";
      open.onclick = async () => {
        try {
          const item = await transact<DraftRecord>(["drafts"], "readonly", (tx, done) => {
            const r = tx.objectStore("drafts").get(key);
            r.onsuccess = () => done(r.result);
          });
          const result = buildConversation({ text: item.base, html: "" }, { restoreMetadata: true });
          const doc = result.conversation;
          doc.source.raw = Object.freeze(item.raw ?? { html: "", text: "" });
          if (item.raw) attachEvidence(doc, sourceIndex(item.raw));
          else restoredSession(doc);
          await restore(result, item);
        } catch {
          fail();
        }
      };
      remove.onclick = () => void drop(String(key));
      list.append(open, remove);
    }
  }
  async function drop(key: string) {
    try {
      if (key === id) {
        last = undefined;
        enable.checked = false;
      }
      await transact(["drafts"], "readwrite", (tx) => {
        tx.objectStore("drafts").delete(key);
      });
      await refresh();
    } catch {
      fail();
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  window.addEventListener("pagehide", flush);
  document.getElementById("btn-info")!.addEventListener(
    "click",
    () =>
      void refresh().catch(() => {
        list.textContent = "IndexedDB unavailable / 数据库不可用";
      }),
  );
  return {
    pause() {
      window.clearTimeout(timer);
      last = undefined;
    },
    enable,
    reset() {
      flush();
      delete enable.dataset.persisted;
      id = crypto.randomUUID();
      base = undefined;
      enable.checked = false;
    },
    resume(key: string) {
      id = key;
      enable.checked = true;
    },
    clear() {
      if (enable.checked) void drop(id);
    },
    schedule(doc: Conversation, mode: DraftMode, value: string, cursor: number) {
      if (!enable.checked) return;
      const sequence = ++generation;
      delete enable.dataset.persisted;
      window.clearTimeout(timer);
      last = () => {
        try {
          base ??= conversationToJson(doc, false);
          const item: DraftRecord = {
            id,
            base,
            title: doc.title,
            time: Date.now(),
            raw: capturedInput(doc),
            mode,
            value,
            cursor,
          };
          void transact(["drafts"], "readwrite", (tx) => {
            tx.objectStore("drafts").put(item, id);
          })
            .then(() => {
              if (item.id === id && sequence === generation && !last)
                enable.dataset.persisted = "true";
            })
            .catch(fail);
        } catch {
          fail();
        }
      };
      timer = window.setTimeout(flush, 250);
    },
  };
}
