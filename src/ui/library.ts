import { transact } from "./database";
import { legacySessions, restoreSession } from "./sessions";
import { capturedInput } from "../core/evidence";
import { buildConversation } from "../core/conversation";
import { conversationToJson } from "../core/serialize/toJson";
import { conversationToPlainText } from "../core/ir";
import { digest, restoreCapture } from "../export/cea";
import { checkAssets, type Asset } from "../export/material";
import type { Conversation, RawInput } from "../core/types";

type Revision = {
  time: string;
  doc: string;
  raw?: string;
  assets: { hash: string; name: string; mime: Asset["mime"] }[];
};
export interface RecordInfo {
  id: string;
  title: string;
  source: string;
  count: number;
  date: string;
  tags: string;
  star: boolean;
  removed: boolean;
  versions: Revision[];
  related: string[];
  progress?: number;
}
type Payload = string | Uint8Array;
function get<T>(store: string, key: string) {
  return transact<T>([store], "readonly", (tx, done) => {
    const r = tx.objectStore(store).get(key);
    r.onsuccess = () => done(r.result);
  });
}
export async function prepare(
  doc: Conversation,
  assets: Asset[] = [],
  includeRaw = false,
  id: string = crypto.randomUUID(),
  time = new Date().toISOString(),
) {
  checkAssets(assets);
  const objects = new Map<string, Payload>();
  async function content(v: Payload) {
    const hash = (typeof v === "string" ? "text:" : "bytes:") + (await digest(v));
    objects.set(hash, v);
    return hash;
  }
  const original = includeRaw ? capturedInput(doc) : null;
  const version: Revision = {
    time,
    doc: await content(conversationToJson(doc, false, doc.createdAt)),
    ...(original ? { raw: await content(JSON.stringify(original)) } : {}),
    assets: await Promise.all(
      assets.map(async (a) => ({ name: a.name, mime: a.mime, hash: await content(a.bytes) })),
    ),
  };
  const info: RecordInfo = {
    id,
    title: doc.title,
    source: doc.source.adapter,
    count: doc.messages.length,
    date: time,
    versions: [version],
    tags: "",
    star: false,
    removed: false,
    related: [],
  };
  return { info, objects };
}
export async function commit(items: Awaited<ReturnType<typeof prepare>>[], migration = false) {
  await transact(["records", "objects", "meta"], "readwrite", (tx) => {
    const records = tx.objectStore("records"),
      objects = tx.objectStore("objects");
    for (const item of items) {
      const { info } = item;
      const prior = records.get(info.id);
      prior.onsuccess = () => {
        const old: RecordInfo | undefined = prior.result;
        if (old && migration) return;
        if (old?.removed) {
          tx.abort();
          return;
        }
        if (old) {
          info.versions = [...old.versions, ...info.versions];
          info.star = old.star;
          info.tags = old.tags;
          info.related = old.related;
          info.progress = old.progress;
        }
        records.put(info, info.id);
        for (const [hash, body] of item.objects) {
          const has = objects.getKey(hash);
          has.onsuccess = () => {
            if (!has.result) objects.put(body, hash);
          };
        }
      };
    }
    if (migration) tx.objectStore("meta").put(true, "migrated");
  });
}
export async function migrate() {
  if (await get("meta", "migrated")) return;
  const items = [];
  for (const legacy of legacySessions()) {
    const saved = restoreSession(legacy);
    if (!saved.ok) throw Error("Invalid legacy session / 旧记录无效，已保留原件");
    const item = await prepare(
      saved.result.conversation,
      [],
      false,
      "legacy:" + legacy.id,
      legacy.savedAt,
    );
    item.info.source = legacy.format;
    items.push(item);
  }
  await commit(items, true);
}
export async function records() {
  return transact<RecordInfo[]>(["records"], "readonly", (tx, done) => {
    const all = tx.objectStore("records").getAll();
    all.onsuccess = () =>
      done(all.result.sort((a: RecordInfo, b: RecordInfo) => b.date.localeCompare(a.date)));
  });
}
async function loadObject(key: string) {
  const obj = await get<Payload>("objects", key);
  if (
    obj === undefined ||
    (typeof obj === "string" ? "text:" : "bytes:") + (await digest(obj)) !== key
  )
    throw Error("Damaged record / 记录损坏，请选择旧版本");
  return obj;
}
export async function loadRecord(info: RecordInfo, revision = info.versions.length - 1) {
  const v = info.versions[revision];
  const text = (await loadObject(v.doc)) as string;
  const result = buildConversation({ html: "", text }, { restoreMetadata: true });
  const raw = v.raw ? (JSON.parse((await loadObject(v.raw)) as string) as RawInput) : null;
  restoreCapture(result.conversation, raw);
  if (revision === info.versions.length - 1) result.conversation.title = info.title;
  const assets = await Promise.all(
    v.assets.map(async (a) => ({
      name: a.name,
      mime: a.mime,
      bytes: (await loadObject(a.hash)) as Uint8Array,
    })),
  );
  checkAssets(assets);
  return { result, assets, raw };
}
export async function editRecords(
  ids: string[],
  changes: Partial<
    Pick<RecordInfo, "title" | "star" | "tags" | "removed" | "progress" | "related">
  >,
) {
  await transact(["records"], "readwrite", (tx) => {
    const store = tx.objectStore("records");
    for (const id of ids) {
      const r = store.get(id);
      r.onsuccess = () => {
        if (!r.result) {
          tx.abort();
          return;
        }
        store.put({ ...r.result, ...changes }, id);
      };
    }
  });
}
export async function matches(info: RecordInfo, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const title = [info.title, info.tags, info.source, info.date].join(" ").toLowerCase();
  const rest = words.filter((w) => !title.includes(w));
  if (!rest.length) return true;
  const body = conversationToPlainText((await loadRecord(info)).result.conversation).toLowerCase();
  return rest.every((w) => body.includes(w));
}
export async function purge(ids: Set<string>) {
  // Reference scan and deletion share the write transaction with concurrent writers.
  await transact(["records", "objects"], "readwrite", (tx) => {
    const store = tx.objectStore("records"),
      all = store.getAll();
    all.onsuccess = () => {
      const keep = new Set<string>(),
        drop = new Set<string>();
      for (const info of all.result as RecordInfo[]) {
        const deleting = info.removed && ids.has(info.id);
        if (deleting) store.delete(info.id);
        const target = deleting ? drop : keep;
        for (const v of info.versions) {
          target.add(v.doc);
          if (v.raw) target.add(v.raw);
          for (const a of v.assets) target.add(a.hash);
        }
      }
      for (const key of drop) if (!keep.has(key)) tx.objectStore("objects").delete(key);
    };
  });
}
