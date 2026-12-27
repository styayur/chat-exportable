import { expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { buildConversation } from "../../src/core/conversation";
import { importCEA, exportCEA, migrateCEA } from "../../src/export/cea";
import { readArchive, storeZip, deflateZip } from "../../src/export/zip";
import { LIMITS } from "../../src/core/limits";
it("transcodes verified entries without changing originals, manifests or inert extensions", async () => {
  vi.stubGlobal("crypto", webcrypto);
  try {
    const doc = buildConversation({ text: "Archive ".repeat(350), html: "" }).conversation;
    const options = {
      includeOriginal: true,
      extensions: { "lab.note": "<script>not code</script>" },
    };
    const before = await exportCEA(doc, options);
    const packed = await migrateCEA(before, "deflate");
    expect(packed.length).toBeLessThan(before.length);
    expect((await importCEA(packed)).extensions).toEqual(options.extensions);
    const restored = await migrateCEA(packed);
    expect(Buffer.compare(Buffer.from(restored), Buffer.from(before))).toBe(0);
    await expect(exportCEA(doc, { extensions: { __invalid: "x" } })).rejects.toThrow();
    const broken = packed.slice();
    broken[broken.length - 30] ^= 1;
    await expect(migrateCEA(broken)).rejects.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});
it("bounds expansion, refuses forged methods, CRC and central directory mismatch", async () => {
  const parts = { file: new TextEncoder().encode("Z".repeat(4096)) };
  const packed = await deflateZip(parts);
  const view = new DataView(packed.buffer);
  expect(view.getUint16(8, true)).toBe(8);
  const central = view.getUint32(packed.length - 6, true);
  expect(view.getUint32(central, true)).toBe(0x02014b50);
  expect(view.getUint16(central + 10, true)).toBe(8);
  expect(view.getUint16(central + 34, true)).toBe(0);
  const multi = packed.slice();
  new DataView(multi.buffer).setUint16(central + 34, 1, true);
  await expect(readArchive(multi)).rejects.toThrow();
  for (const [offset, size] of [
    [8, 12],
    [22, 2],
    [22, LIMITS.maxArchiveBytes + 1],
    [14, 42],
    [18, 0],
  ]) {
    const corrupt = packed.slice();
    new DataView(corrupt.buffer).setUint32(offset, size, true);
    await expect(readArchive(corrupt)).rejects.toThrow();
  }
  expect(Array.from((await readArchive(storeZip(parts))).file)).toEqual(Array.from(parts.file));
});
