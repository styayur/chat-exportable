import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public", "icons");
mkdirSync(outDir, { recursive: true });

const BG = [49, 91, 80];
const PAPER = [248, 250, 246];

function crcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}
const CRC = crcTable();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function roundedRect(x, y, x0, y0, x1, y1, radius) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = x < x0 + radius ? x0 + radius : x > x1 - radius ? x1 - radius : x;
  const cy = y < y0 + radius ? y0 + radius : y > y1 - radius ? y1 - radius : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insidePaper(x, y, base, lineWidth, barHeight) {
  const u = x / base;
  const v = y / base;
  if (roundedRect(u, v, 0.27, 0.215, 0.73, 0.785, 0.06)) return "paper";
  const bars = [
    [0.37, 0.63, 0.385],
    [0.37, 0.63, 0.5],
    [0.37, 0.555, 0.615],
  ];
  for (const [x0, x1, cy] of bars) {
    if (roundedRect(u, v, x0, cy - barHeight / 2, x1, cy + barHeight / 2, lineWidth / 2)) return "line";
  }
  return "none";
}

function renderIcon(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4;
  const lineWidth = 0.045;
  const barHeight = 0.042;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let bgCoverage = 0;
      let paperCoverage = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = px + (sx + 0.5) / samples;
          const y = py + (sy + 0.5) / samples;
          const inBg = maskable || roundedRect(x, y, 0, 0, size, size, size * 0.22);
          if (!inBg) continue;
          bgCoverage += 1;
          const kind = insidePaper(x, y, size, lineWidth, barHeight);
          if (kind === "paper" || kind === "line") paperCoverage += 1;
        }
      }
      const total = samples * samples;
      const alpha = bgCoverage / total;
      const paperMix = paperCoverage / total;
      const r = BG[0] * (1 - paperMix) + PAPER[0] * paperMix;
      const g = BG[1] * (1 - paperMix) + PAPER[1] * paperMix;
      const b = BG[2] * (1 - paperMix) + PAPER[2] * paperMix;
      const i = (py * size + px) * 4;
      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, size, rgba);
}

const outputs = [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  ["icon-maskable-512.png", 512, { maskable: true }],
  ["apple-touch-icon.png", 180, { maskable: true }],
];

for (const [name, size, opts] of outputs) {
  const png = renderIcon(size, opts);
  writeFileSync(resolve(outDir, name), png);
  console.log(`wrote public/icons/${name} (${size}x${size}, ${(png.length / 1024).toFixed(1)} KiB)`);
}
