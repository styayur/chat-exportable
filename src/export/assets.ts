import { LIMITS } from "../core/limits";

export interface Asset {
  name: string;
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg" | "text/plain";
}
export function checkAssets(assets: Asset[]) {
  if (assets.length > 48 || assets.reduce((s, a) => s + a.bytes.length, 0) > LIMITS.maxAssetBytes)
    throw Error("Asset budget / 附件超过容量");
  for (const { mime, name, bytes } of assets) {
    if (!name || name.length > 250 || /[/\\\p{Cc}]/u.test(name) || !bytes.length)
      throw Error("Invalid asset name or empty file");
    if (mime === "text/plain") {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      continue;
    }
    if (bytes.length > 1800000) throw Error("Image exceeds 1.8 MB");
    if (mime === "image/png" && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b))
      continue;
    if (mime === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) continue;
    throw Error("PNG, JPEG or UTF-8 text only");
  }
}
export function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
}
