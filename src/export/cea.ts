import { readArchive, deflateZip, storeZip } from "./zip";
import { withImages, checkAssets, type Asset } from "./material";
import { conversationToJson } from "../core/serialize/toJson";
import { buildOfflineHtml } from "./exportHtml";
import { attachEvidence, capturedInput, restoredSession, sourceIndex } from "../core/evidence";
import { LIMITS } from "../core/limits";
import { acquire } from "../core/acquisition";
import { buildConversation } from "../core/conversation";
import type { Conversation, RawInput } from "../core/types";
import { DiagnosticsCollector } from "../core/diagnostics";

const encode = (s: string) => new TextEncoder().encode(s);
const decode = (bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
export async function digest(data: string | Uint8Array) {
  const bytes = typeof data === "string" ? encode(data) : new Uint8Array(data);
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sums(parts: Record<string, Uint8Array>) {
  let lines = "";
  for (const file of Object.keys(parts).sort())
    if (file !== "SHA256SUMS") lines += (await digest(parts[file])) + "  " + file + "\n";
  return lines;
}
const documentPath = "document/conversation.json";
const rawPaths = ["original/clipboard.html.txt", "original/clipboard.txt"];
function assetPath(type: string, i: number) {
  return type === "text/plain"
    ? "assets/attachments/" + i + ".txt"
    : "assets/images/" + i + (type === "image/png" ? ".png" : ".jpg");
}
function extensions(value: unknown) {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 32)
    throw Error("Invalid extensions");
  for (const [key, data] of Object.entries(value)) {
    if (
      !/^[a-z][a-z0-9-]{0,31}\.[a-z][a-z0-9-]{0,31}$/.test(key) ||
      typeof data !== "string" ||
      data.length > 1024
    )
      throw Error("Invalid extension");
  }
  return { ...value } as Record<string, string>;
}
export interface ArchiveOptions {
  compression?: "store" | "deflate";
  extensions?: Record<string, string>;
  includeOriginal?: boolean;
  assets?: Asset[];
  locale?: "zh" | "en";
}
export async function exportCEA(doc: Conversation, options: ArchiveOptions = {}) {
  const parts: Record<string, Uint8Array> = {};
  const assets = options.assets ?? [];
  checkAssets(assets);
  const raw = options.includeOriginal ? capturedInput(doc) : null;
  if (options.includeOriginal && !raw) throw Error("No original available / 缺少原始材料");
  const manifest = {
    format: "chat-exportable/archive",
    version: 1,
    original: !!raw,
    ...(options.extensions ? { extensions: extensions(options.extensions) } : {}),
    assets: assets.map((asset, i) => {
      const path = assetPath(asset.mime, i);
      parts[path] = asset.bytes;
      return { name: asset.name, mime: asset.mime, path };
    }),
  };
  parts["manifest.json"] = encode(JSON.stringify(manifest));
  if (parts["manifest.json"].length > 65536) throw Error("Manifest limit");
  parts[documentPath] = encode(conversationToJson(doc, false));
  if (raw) {
    if (/[\uD800-\uDFFF]/u.test(raw.html + raw.text)) throw Error("Invalid Unicode in source");
    parts[rawPaths[0]] = encode(raw.html);
    parts[rawPaths[1]] = encode(raw.text);
  }
  parts["provenance.json"] = encode(
    JSON.stringify({
      source: doc.source.adapter,
      created: doc.createdAt,
      original: !!raw,
      modified: doc.diagnostics.some((d) => d.code.includes("edited")),
    }),
  );
  parts["preview.html"] = encode(
    (await buildOfflineHtml(withImages(doc, assets), { assets, locale: options.locale })).html,
  );
  parts.SHA256SUMS = encode(await sums(parts));
  return options.compression === "deflate" ? deflateZip(parts) : storeZip(parts);
}
export function restoreCapture(doc: Conversation, raw: RawInput | null) {
  doc.source.raw = Object.freeze(raw ?? { html: "", text: "" });
  if (raw) {
    if (raw.html.length > LIMITS.maxHtmlChars || raw.text.length > LIMITS.maxJsonChars)
      throw Error("Source limit");
    attachEvidence(doc, sourceIndex(raw));
  } else restoredSession(doc);
}
export async function importCEA(input: Uint8Array) {
  return verifyArchive(await readArchive(input));
}
async function verifyArchive(parts: Record<string, Uint8Array>) {
  const required = ["manifest.json", documentPath, "preview.html", "provenance.json", "SHA256SUMS"];
  if (
    required.some((k) => !parts[k]) ||
    parts["manifest.json"].length > 65536 ||
    parts["provenance.json"].length > LIMITS.maxFileBytes ||
    parts.SHA256SUMS.length > 64000 ||
    decode(parts.SHA256SUMS) !== (await sums(parts))
  )
    throw Error("CEA integrity failure / 档案校验失败");
  const m = JSON.parse(decode(parts["manifest.json"]));
  if (
    m?.format !== "chat-exportable/archive" ||
    m.version !== 1 ||
    typeof m.original !== "boolean" ||
    !Array.isArray(m.assets) ||
    m.assets.length > 48 ||
    Object.keys(m).some(
      (k) => !["format", "version", "original", "assets", "extensions"].includes(k),
    )
  )
    throw Error("Unknown CEA manifest / 不支持的档案版本");
  const extra = extensions(m.extensions);
  const assets: Asset[] = m.assets.map((a: Record<string, unknown>, i: number) => {
    if (
      !a ||
      typeof a.name !== "string" ||
      typeof a.mime !== "string" ||
      !["text/plain", "image/png", "image/jpeg"].includes(a.mime) ||
      Object.keys(a).length !== 3
    )
      throw Error("Invalid asset");
    const key = assetPath(a.mime, i);
    if (key !== a.path || !parts[key]) throw Error("Invalid asset path");
    required.push(key);
    return { name: a.name, mime: a.mime, bytes: parts[key].slice() };
  });
  checkAssets(assets);
  if (m.original) required.push(...rawPaths);
  if (required.length !== Object.keys(parts).length || required.some((k) => !parts[k]))
    throw Error("Unexpected CEA entry");
  // Neither the bundled preview nor provenance declarations are trusted or mounted.
  const json = decode(parts[documentPath]);
  const result = buildConversation({ text: json, html: "" }, { restoreMetadata: true });
  if (result.conversation.source.format !== "conversation-json")
    throw Error("Not conversation JSON");
  const raw = m.original
    ? { html: decode(parts[rawPaths[0]]), text: decode(parts[rawPaths[1]]) }
    : null;
  restoreCapture(result.conversation, raw);
  const diagnostic = new DiagnosticsCollector();
  diagnostic.info(
    "cea-verified",
    "Checksums match, origin unverified / 文件校验通过，来源未经认证",
  );
  result.conversation.diagnostics = result.conversation.diagnostics.filter(
    (d) => d.code !== "cea-verified",
  );
  result.conversation.diagnostics.push(...diagnostic.list());
  return {
    result,
    extensions: extra,
    assets,
    raw,
    reparse: () => {
      if (!raw) throw Error("No original");
      return acquire(raw);
    },
  };
}

// Profile migration never re-renders, reinterprets, or drops original entries.
export async function migrateCEA(input: Uint8Array, compression: "store" | "deflate" = "store") {
  const parts = await readArchive(input);
  await verifyArchive(parts);
  const output = compression === "deflate" ? await deflateZip(parts) : storeZip(parts);
  await importCEA(output);
  return output;
}
