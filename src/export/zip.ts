import { LIMITS } from "../core/limits";
export function storeZip(parts: Record<string, string | Uint8Array>) {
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
    return { name: utf8.encode(path), data, crc: ~crc, offset: 0 };
  });
  if (
    files.length > LIMITS.maxArchiveEntries ||
    files.reduce((n, f) => n + 76 + 2 * f.name.length + f.data.length, 22) > LIMITS.maxArchiveBytes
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
    short(0);
    short(0);
    short(33);
    long(file.crc);
    long(file.data.length);
    long(file.data.length);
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
    short(0);
    short(0);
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

// CEA's deterministic STORE profile. Reject before allocating or decoding entry bodies.
// Canonical re-encoding also checks CRC, flags, central names, offsets and end record.
export function readZip(bytes: Uint8Array) {
  const bad = () => {
    throw Error("Invalid or damaged ZIP / 归档结构无效或已损坏");
  };
  if (bytes.length < 22 || bytes.length > LIMITS.maxArchiveBytes) bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Record<string, Uint8Array> = Object.create(null);
  let i = 0,
    count = 0;
  while (i + 30 <= bytes.length && view.getUint32(i, true) === 0x04034b50) {
    const size = view.getUint32(i + 18, true),
      length = view.getUint16(i + 26, true);
    if (
      ++count > LIMITS.maxArchiveEntries ||
      length > 160 ||
      !length ||
      view.getUint32(i + 6, true) !== 0 ||
      view.getUint16(i + 28, true) !== 0 ||
      view.getUint32(i + 22, true) !== size ||
      i + 30 + length + size > bytes.length
    )
      bad();
    i += 30;
    const key = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(i, i + length));
    if (!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.[a-zA-Z0-9_-]+){0,2}$/.test(key) || key in parts)
      bad();
    i += length;
    parts[key] = bytes.subarray(i, i + size);
    i += size;
  }
  const canonical = storeZip(parts);
  if (!count || canonical.length !== bytes.length || !canonical.every((b, j) => bytes[j] === b))
    bad();
  return parts;
}
