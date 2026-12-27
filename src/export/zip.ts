import { LIMITS } from "../core/limits";
type Parts = Record<string, string | Uint8Array>;
export function storeZip(parts: Parts) {
  return assemble(parts, new Map());
}
function assemble(parts: Parts, compressed: Map<string, Uint8Array>) {
  const utf8 = new TextEncoder();
  const files = Object.entries(parts).map(([path, xml]) => {
    if (!/^[\w.\[\]/-]+$/.test(path) || path.split("/").some((x) => !x || x === "." || x === ".."))
      throw Error("Invalid ZIP path");
    const data = typeof xml === "string" ? utf8.encode(xml) : xml;
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return {
      name: utf8.encode(path),
      data: compressed.get(path) ?? data,
      method: compressed.has(path) ? 8 : 0,
      size: data.length,
      crc: ~crc,
      offset: 0,
    };
  });
  if (
    files.length > LIMITS.maxArchiveEntries ||
    files.reduce((n, f) => n + 76 + 2 * f.name.length + f.size, 22) > LIMITS.maxArchiveBytes
  )
    throw Error("ZIP budget / 超过归档容量");
  const bytes = new Uint8Array(
    files.reduce((n, f) => n + 76 + 2 * f.name.length + f.data.length, 22),
  );
  const view = new DataView(bytes.buffer);
  let pos = 0;
  const short = (n: number) => {
    view.setUint16(pos, n, true);
    pos += 2;
  };
  const long = (n: number) => {
    view.setUint32(pos, n, true);
    pos += 4;
  };
  const write = (v: Uint8Array) => {
    bytes.set(v, pos);
    pos += v.length;
  };
  const fields = (file: (typeof files)[number]) => {
    short(20);
    short(0);
    short(file.method);
    short(0);
    short(33);
    long(file.crc);
    long(file.data.length);
    long(file.size);
    short(file.name.length);
    short(0);
  };
  for (const file of files) {
    file.offset = pos;
    long(0x04034b50);
    fields(file);
    write(file.name);
    write(file.data);
  }
  const start = pos;
  for (const file of files) {
    long(0x02014b50);
    short(20);
    fields(file);
    short(0); // comment length
    short(0); // disk number start (single-file archive)
    short(0);
    long(0);
    long(file.offset);
    write(file.name);
  }
  const size = pos - start;
  long(0x06054b50);
  short(0);
  short(0);
  short(files.length);
  short(files.length);
  long(size);
  long(start);
  short(0);
  return bytes;
}

// All lengths, aggregate expansion, methods and local paths are checked before
// decompression. Compare the complete canonical envelope (including central
// directory, CRCs and offsets) using the original compressed streams.
function bad(): never {
  throw Error("Invalid or damaged ZIP / 归档结构无效或已损坏");
}
function scan(bytes: Uint8Array, deflate: boolean) {
  if (bytes.length < 22 || bytes.length > LIMITS.maxArchiveBytes) bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, { size: number; method: number; data: Uint8Array }>();
  let i = 0,
    total = 22;
  while (i + 30 <= bytes.length && view.getUint32(i, true) === 0x04034b50) {
    const length = view.getUint16(i + 26, true),
      method = view.getUint16(i + 8, true);
    const size = view.getUint32(i + 22, true),
      packed = view.getUint32(i + 18, true);
    total += 76 + length * 2 + size;
    if (
      entries.size >= LIMITS.maxArchiveEntries ||
      total > LIMITS.maxArchiveBytes ||
      !length ||
      length > 160 ||
      i + 30 + length + packed > bytes.length ||
      view.getUint16(i + 6, true) !== 0 ||
      view.getUint16(i + 28, true) !== 0 ||
      (method === 0 ? packed !== size : !deflate || method !== 8 || !packed)
    )
      bad();
    i += 30;
    const key = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(i, i + length));
    if (
      !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.[a-zA-Z0-9_-]+){0,2}$/.test(key) ||
      entries.has(key)
    )
      bad();
    i += length;
    entries.set(key, { method, size, data: bytes.subarray(i, i + packed) });
    i += packed;
  }
  if (!entries.size || view.getUint32(bytes.length - 22, true) !== 0x06054b50) bad();
  return entries;
}
function verify(
  bytes: Uint8Array,
  parts: Record<string, Uint8Array>,
  streams = new Map<string, Uint8Array>(),
) {
  const canonical = assemble(parts, streams);
  if (canonical.length !== bytes.length || !canonical.every((b, j) => bytes[j] === b)) bad();
  return parts;
}
export function readZip(bytes: Uint8Array) {
  const parts: Record<string, Uint8Array> = Object.create(null);
  for (const [key, { data }] of scan(bytes, false)) parts[key] = data;
  return verify(bytes, parts);
}
export async function deflateZip(parts: Record<string, Uint8Array>) {
  if (
    Object.keys(parts).length > LIMITS.maxArchiveEntries ||
    Object.values(parts).reduce((s, v) => s + v.length, 0) > LIMITS.maxArchiveBytes
  )
    bad();
  const streams = new Map<string, Uint8Array>();
  for (const [key, data] of Object.entries(parts)) {
    if (data.length < 256) continue;
    const stream = new Response(new Uint8Array(data)).body!.pipeThrough(
      new CompressionStream("deflate-raw"),
    );
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    if (compressed.length < data.length) streams.set(key, compressed);
  }
  return assemble(parts, streams);
}
export async function readArchive(bytes: Uint8Array) {
  const parts: Record<string, Uint8Array> = Object.create(null),
    streams = new Map<string, Uint8Array>();
  for (const [key, { size, data, method }] of scan(bytes, true)) {
    if (!method) {
      parts[key] = data;
      continue;
    }
    const output = new Uint8Array(size);
    // Feed bounded chunks. A single write of attacker-controlled compressed
    // bytes could queue a large expansion before the first size check.
    let cursor = 0;
    const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(controller) {
        if (cursor === data.length) {
          controller.close();
          return;
        }
        const end = Math.min(cursor + 2048, data.length);
        controller.enqueue(new Uint8Array(data.subarray(cursor, end)));
        cursor = end;
      },
    });
    const reader = input.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    let offset = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > size) bad();
        output.set(value, offset);
        offset += value.byteLength;
      }
    } catch {
      await reader.cancel().catch(() => {});
      bad();
    }
    if (offset !== size) bad();
    streams.set(key, data);
    parts[key] = output;
  }
  return verify(bytes, parts, streams);
}
