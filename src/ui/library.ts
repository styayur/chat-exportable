import { buildFilter, candidate, usable, type Filter } from "../core/catalog";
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
  anchor?: string;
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
  const projection = searchable(doc, assets);
  const index =
    projection.length > 50000 ? await backgroundFilter(projection) : buildFilter(projection);
  return { info, objects, index };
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
          info.anchor = old.anchor;
        }
        records.put(info, info.id);
        tx.objectStore("meta").put(
          { id: info.id, key: versionKey(info), filter: item.index },
          prefix + info.id,
        );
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
    Pick<RecordInfo, "anchor" | "title" | "star" | "tags" | "removed" | "progress" | "related">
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
const prefix = "search:1:";
function versionKey(info: RecordInfo) {
  const v = info.versions.at(-1)!;
  return JSON.stringify([v.doc, v.assets]);
}
function searchable(doc: Conversation, assets: Asset[]) {
  return [
    conversationToPlainText(doc),
    ...assets.flatMap((a) => [
      a.name,
      a.mime === "text/plain" ? new TextDecoder().decode(a.bytes) : "",
    ]),
  ].join("\n");
}
async function backgroundFilter(value: string) {
  let worker: Worker | undefined, timer: number | undefined;
  try {
    worker = new Worker(new URL("./catalog.worker.ts", import.meta.url), { type: "module" });
    const current = worker;
    return await new Promise<Filter>((resolve, reject) => {
      timer = window.setTimeout(reject, 8000);
      current.onmessage = (e) => resolve(e.data);
      current.onerror = reject;
      current.postMessage(value);
    });
  } catch {
    return buildFilter(value);
  } finally {
    clearTimeout(timer);
    worker?.terminate();
  }
}
type Cached = { id: string; key: string; filter: Filter };
export type Hit = { info: RecordInfo; score: number; term?: string; snippet?: string };
export function createCatalog(items: RecordInfo[]) {
  let cached: Promise<Map<string, Cached>> | undefined;
  const cache = () =>
    (cached ??= transact<Cached[]>(["meta"], "readonly", (tx, done) => {
      const request = tx.objectStore("meta").getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"));
      request.onsuccess = () => done(request.result);
    })
      .then(
        (rows) =>
          new Map(
            rows
              .filter((row) => row && typeof row.id === "string" && usable(row.filter))
              .map((row) => [row.id, row]),
          ),
      )
      .catch((e) => {
        cached = undefined;
        throw e;
      }));
  return async function search(query: string, cancelled = () => false, rebuild = false) {
    const words = [...new Set(query.toLowerCase().trim().split(/\s+/).filter(Boolean))];
    if (query.length > 1024 || words.length > 32) throw Error("Search limit / 查询过长");
    if (!words.length && !rebuild) return items.map((info) => ({ info, score: 0 }) as Hit);
    const table = await cache();
    const hits: Hit[] = [];
    let pending: Cached[] = [];
    async function flush() {
      if (!pending.length) return;
      const batch = pending;
      pending = [];
      await transact(["records", "meta"], "readwrite", (tx) => {
        for (const entry of batch) {
          const request = tx.objectStore("records").get(entry.id);
          request.onsuccess = () => {
            if (request.result && versionKey(request.result) === entry.key)
              tx.objectStore("meta").put(entry, prefix + entry.id);
          };
        }
      });
    }
    for (const info of items) {
      if (cancelled()) return [];
      let score = 0;
      const title = info.title.toLowerCase(),
        tags = info.tags.toLowerCase(),
        source = (info.source + " " + info.date).toLowerCase();
      const rest = words.filter((w) => {
        if (title.includes(w)) score += 8;
        else if (tags.includes(w)) score += 5;
        else if (source.includes(w)) score += 3;
        else return true;
        return false;
      });
      if (!rest.length && !rebuild) {
        hits.push({ info, score });
        continue;
      }
      const entry = table.get(info.id);
      const key = versionKey(info);
      const missing = rebuild || entry?.key !== key;
      if (!missing && !candidate(entry.filter, rest)) continue;
      const { result, assets } = await loadRecord(info);
      const body = searchable(result.conversation, assets);
      if (missing) {
        const filter = body.length > 50000 ? await backgroundFilter(body) : buildFilter(body);
        const next = { id: info.id, key, filter };
        table.set(info.id, next);
        pending.push(next);
        if (pending.length >= 32) await flush();
      }
      const lower = body.toLowerCase();
      if (rest.every((w) => lower.includes(w))) {
        const term = rest[0],
          i = term ? lower.indexOf(term) : 0;
        hits.push({
          info,
          score: score + rest.length,
          term,
          snippet: term ? body.slice(Math.max(0, i - 32), i + term.length + 50) : undefined,
        });
      }
    }
    await flush();
    return hits.sort((a, b) => b.score - a.score);
  };
}
export async function purge(ids: Set<string>) {
  // Reference scan and deletion share the write transaction with concurrent writers.
  await transact(["records", "objects", "meta"], "readwrite", (tx) => {
    const store = tx.objectStore("records"),
      all = store.getAll();
    all.onsuccess = () => {
      const keep = new Set<string>(),
        drop = new Set<string>();
      for (const info of all.result as RecordInfo[]) {
        const deleting = info.removed && ids.has(info.id);
        if (deleting) {
          store.delete(info.id);
          tx.objectStore("meta").delete(prefix + info.id);
        }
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
