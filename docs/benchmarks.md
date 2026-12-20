# Benchmarks

All numbers below come from actual runs of `npm run bench` and `npm run bench:browser` on the recorded machine; none are estimated. The corpora are **synthetic** (no real ChatGPT clipboard capture was available) and mix headings, Chinese/English prose, lists, tables, inline/block math, fenced TypeScript code and blockquotes. Each tool runs 3 iterations per size and reports the median.

## Environment (both runs)

- Date: 2026-12-20T19:00Z (local 2026-12-21)
- Node: v26.14.0
- Platform: win32 x64
- CPU: AMD Ryzen 7 H 255 w/ Radeon 780M Graphics
- Memory: 22.8 GB
- Browser: Chromium 161.0.8219.4 (Playwright headless)
- Build measured: production `dist/` from `npm run build` (Vite 8)

## Node + jsdom (`npm run bench`)

Real parse + normalization + DOM render with real Shiki highlighting and KaTeX rendering. Memory is heap delta (`process.memoryUsage().heapUsed` before/after, after forced GC).

| Format | Target | Input (UTF-8) | Parse ms | Render ms | Total ms | Messages | Blocks | Code blocks | Math | Tables | Heap delta MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| markdown | 10 KB | 14.0 KiB | 10.20 | 25.03 | 35.23 | 1 | 76 | 3 | 6 | 3 | 1.1 |
| html | 10 KB | 18.4 KiB | 9.86 | 16.64 | 26.50 | 4 | 36 | 2 | 4 | 2 | 0.9 |
| markdown | 100 KB | 102.4 KiB | 51.20 | 104.27 | 155.47 | 1 | 551 | 22 | 44 | 22 | 2.7 |
| html | 100 KB | 101.1 KiB | 17.97 | 47.72 | 65.69 | 22 | 198 | 11 | 22 | 11 | 2.6 |
| markdown | 1 MB | 1024.3 KiB | 692.02 | 1404.19 | 2096.21 | 1 | 5501 | 220 | 440 | 220 | 21.1 |
| html | 1 MB | 1029.6 KiB | 325.92 | 585.89 | 911.81 | 224 | 2016 | 112 | 224 | 112 | 23.3 |

Notes:

- The 10 KB corpus overshoots slightly (14.0/18.4 KiB) because one synthetic section/turn is added as an indivisible unit; the 100 KB and 1 MB targets land within ~3%.
- The 1 MB Markdown corpus contains 440 formulas; `LIMITS.maxMathFormulas` is 400, so 40 overflow formulas degrade to plain TeX fallback and `renderCounts.math` is 400 while parsed `mathCount` is 440. This is intentional limit behaviour, not a missing measurement.
- `LIMITS.maxBlocks` is 40,000 and `LIMITS.maxMessages` is 1,500; all corpora stay inside those limits (the 1 MB HTML corpus has 224 messages / 2,016 blocks).

## Real browser (`npm run bench:browser`)

Chromium against the production build served by `vite preview`; timings come from the app's own `performance.now()` measurements exposed via `window.__chatExportable.getState()`.

| Target | Input (UTF-8) | Parse ms | Render ms | Total ms | Highlighted code | Plain code | Math | Heap delta MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 KB | 14.0 KiB | 6.10 | 5.40 | 11.50 | 3 | 0 | 6 | 0.0 |
| 100 KB | 102.4 KiB | 25.90 | 27.70 | 53.60 | 22 | 0 | 44 | 0.0 |
| 1 MB | 1024.3 KiB | 229.00 | 279.40 | 508.40 | 220 | 0 | 400 | 0.0 |

Notes:

- Browser timings are much lower than jsdom because the corpus renders into real Chromium layout/Shiki instead of jsdom's DOM emulation; treat the two suites as separate comparisons, not as competing numbers.
- Chromium's `performance.memory.usedJSHeapSize` is coarse in headless mode and reported a 0.0 MB delta at this sampling resolution; use the Node heap-delta column above as the memory indicator for these runs.

## Bundle size

- Built `dist/` on disk: **7.15 MiB** (includes the full PWA precache: app shell, KaTeX fonts/CSS, and all Shiki language chunks + Mermaid renderer chunks so offline rendering does not depend on an online lazy fetch).
- `dist/sw.js` Workbox precache manifest: 324 entries, ~7.1 MiB (7288.69 KiB) (from the `npm run build` log of this build).
- `renderer` and language chunks are still split by Vite for first-load efficiency; the service worker precaches them after first visit.
