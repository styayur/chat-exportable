// Character n-grams support exact substrings including single CJK characters.
// Bits only exclude impossible candidates. Confirm every hit against its source.
export interface Filter {
  bits: Uint32Array;
  check: number;
}
function checksum(bits: Uint32Array) {
  let hash = 0;
  for (const n of bits) hash = Math.imul(hash ^ n, 16777619);
  return hash;
}
function scan(s: string, n: number, visit: (index: number) => boolean) {
  for (let i = 0; i + n <= s.length; i++) {
    let h = 0;
    for (let j = 0; j < n; j++) h = Math.imul(h ^ s.charCodeAt(i + j), 16777619);
    if (!visit((h ^ (h >>> 16)) >>> 0)) return false;
  }
  return true;
}
export function buildFilter(text: string): Filter {
  const value = text.toLowerCase();
  const bits = new Uint32Array(
    2 ** Math.min(12, Math.max(4, Math.ceil(Math.log2(value.length || 1)))),
  );
  for (let n = 1; n <= 3; n++)
    scan(value, n, (h) => {
      bits[(h >>> 5) & (bits.length - 1)] |= 1 << (h & 31);
      return true;
    });
  return { bits, check: checksum(bits) };
}
export function usable(f?: Filter): f is Filter {
  return (
    !!f &&
    f.bits instanceof Uint32Array &&
    f.bits.length >= 16 &&
    f.bits.length <= 4096 &&
    checksum(f.bits) === f.check
  );
}
export function candidate(f: Filter, words: string[]) {
  const bits = f.bits;
  return words.every((w) =>
    scan(
      w,
      Math.min(w.length, 3),
      (h) => !!(bits[(h >>> 5) & (bits.length - 1)] & (1 << (h & 31))),
    ),
  );
}
