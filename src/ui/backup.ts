import { commit, loadRecord, prepare, type RecordInfo } from "./library";
import { readZip, storeZip } from "../export/zip";
import { exportCEA, importCEA, digest } from "../export/cea";
import { LIMITS } from "../core/limits";

const utf8 = new TextEncoder();
export async function backup(items: RecordInfo[], history = true) {
  const parts: Record<string, Uint8Array> = {};
  let n = 0,
    size = 0;
  const entries = [];
  for (const info of items) {
    const versions = [];
    for (const [i, v] of info.versions.entries()) {
      if (!history && i !== info.versions.length - 1) continue;
      if (++n > LIMITS.maxArchiveEntries - 2) throw Error("Split the backup / 请分批备份");
      const { result, assets, raw } = await loadRecord(info, i);
      const bytes = await exportCEA(result.conversation, {
        assets,
        includeOriginal: history && !!raw,
      });
      size += bytes.length;
      if (size > LIMITS.maxArchiveBytes) throw Error("Split the backup / 请分批备份");
      parts["records/" + n + ".cea"] = bytes;
      versions.push({ time: v.time, sha256: await digest(bytes) });
    }
    entries.push({
      title: info.title,
      source: info.source,
      star: info.star,
      tags: info.tags,
      removed: info.removed,
      progress: history ? info.progress : undefined,
      anchor: history ? info.anchor : undefined,
      versions,
      related: info.related.map((id) => items.findIndex((x) => x.id === id)).filter((n) => n >= 0),
    });
  }
  parts["library.json"] = utf8.encode(JSON.stringify({ version: 1, entries }));
  if (parts["library.json"].length > 2_000_000) throw Error("Backup metadata limit");
  parts.SHA256 = utf8.encode(await digest(parts["library.json"]));
  return storeZip(parts);
}
export async function restoreBackup(bytes: Uint8Array) {
  const parts = readZip(bytes),
    json = parts["library.json"];
  const decode = (s: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(s);
  if (
    !json ||
    json.length > 2_000_000 ||
    !parts.SHA256 ||
    (await digest(json)) !== decode(parts.SHA256)
  )
    throw Error("Backup integrity failure");
  const { version, entries } = JSON.parse(decode(json));
  if (
    version !== 1 ||
    !Array.isArray(entries) ||
    entries.length < 1 ||
    entries.length > LIMITS.maxArchiveEntries
  )
    throw Error("Unknown backup");
  const ids = entries.map(() => crypto.randomUUID());
  const restored: Awaited<ReturnType<typeof prepare>>[] = [];
  let n = 0;
  for (const [index, item] of entries.entries()) {
    if (
      !Array.isArray(item.versions) ||
      !item.versions.length ||
      typeof item.title !== "string" ||
      typeof item.source !== "string" ||
      typeof item.tags !== "string" ||
      (item.progress !== undefined &&
        (!Number.isFinite(item.progress) || item.progress < 0 || item.progress > 1)) ||
      (item.anchor !== undefined &&
        (typeof item.anchor !== "string" || !/^n[1-9]\d{0,14}$/.test(item.anchor))) ||
      !Array.isArray(item.related) ||
      item.related.length > entries.length
    )
      throw Error("Invalid metadata");
    for (const ver of item.versions) {
      const data = parts["records/" + ++n + ".cea"];
      if (
        !data ||
        typeof ver.time !== "string" ||
        !Number.isFinite(Date.parse(ver.time)) ||
        (await digest(data)) !== ver.sha256
      )
        throw Error("Damaged revision");
      const { result, raw, assets } = await importCEA(data);
      const next = await prepare(result.conversation, assets, !!raw, ids[index], ver.time);
      const previous = restored[index];
      if (previous) {
        next.info.versions.unshift(...previous.info.versions);
        for (const [key, payload] of previous.objects) next.objects.set(key, payload);
      }
      Object.assign(next.info, {
        title: item.title,
        source: item.source,
        tags: item.tags,
        star: item.star === true,
        removed: item.removed === true,
        progress: item.progress,
        anchor: item.anchor,
        related: item.related.map((k: number) => {
          if (!Number.isInteger(k) || !ids[k]) throw Error("Missing relation");
          return ids[k];
        }),
      });
      restored[index] = next;
    }
  }
  if (Object.keys(parts).length !== n + 2) throw Error("Unexpected backup entry");
  await commit(restored);
  return restored.length;
}
