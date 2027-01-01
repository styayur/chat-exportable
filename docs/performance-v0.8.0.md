# Universality performance · 2026-12-26

[Raw measurements](performance-v0.8.0.json) · [Historical Empiria numbers](cfb-v3.md) · [Editor design](universality.md)

Both versions were built locally from the same lockfile dependencies on Windows x64, AMD Ryzen 7 H 255 with Radeon 780M Graphics, 22.8 GiB, Node v26.14.0, Playwright 1.66.1, headless Chromium 161.0.8219.4. The baseline is tag v0.7.0 at 8d1df53. The runs below use synthetic inputs and Vite preview. A 10% regression limit applies separately to each ordinary browser size.

## Full document processing

Run `npm run bench:gate -- PATH` from a v0.8.0 checkout with both production builds present. Replace `PATH` with the directory containing the v0.7.0 `dist/` folder. Five alternating pairs use the same three-iteration browser benchmark. Each value is the median of five reported medians for parsing plus rendering. Includes math, lists, tables, prose and repeated TypeScript code. This favors reuse of sanitized highlighting within one render. Unique code blocks may see less benefit.

| Target | Actual bytes | v0.7.0 ms | v0.8.0 ms | Change |
| --- | ---: | ---: | ---: | ---: |
| 10 KB | 14,322 | 13.7 | 10.9 | −20.4% |
| 100 KB | 104,889 | 65.3 | 35.1 | −46.2% |
| 1 MB | 1,048,876 | 539.8 | 349.5 | −35.3% |

Earlier development runs exceeded the limit at 10 KB and 1 MB, then at 100 KB. Highlight reuse improved the next run. The completed build also missed the 10 KB limit while four browser workers were active, 34.0 to 38.2 ms (+12.35%). The table reports the separate repeat with no concurrent E2E run. The raw file retains all five gate summaries and both complete sets of final browser results. Small absolute differences are sensitive to scheduling and background load.

The separate jsdom benchmark (`npm run bench`) used three pairs with alternating order. The first pair's 10 KB Markdown result was 10.9% slower. Median totals across all three pairs were as follows. No assertion of statistical significance is made.

| jsdom input | 10 KB ms, old → new | 100 KB ms, old → new | 1 MB ms, old → new |
| --- | ---: | ---: | ---: |
| Markdown | 76.05 → 64.50 | 278.77 → 175.99 | 2,391.28 → 1,150.61 |
| HTML | 44.14 → 31.27 | 141.23 → 57.50 | 702.40 → 433.38 |

## Editing

Run `npm run bench:editor` here and repeat with CE_SITE_URL set to the old production preview URL. The same harness inserts a heading at the start in three bursts of six input events. It waits for the actual new heading and completion of the busy state, checks the original, and verifies navigation updated. The table gives per-column medians in milliseconds. Input covers synchronous event dispatch. Compute and render use app timings. Preview includes coalescing, browser work and scheduling. Next frame records the next requestAnimationFrame after observing the preview, a proxy for painting. It cannot measure physical display latency. The columns overlap.

| Corpus | Bytes | Old preview | Input | Compute | Render | New preview | Next frame | Path |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Desktop, 1,380 px | 628 | 218.0 | 0.7 | 3.3 | 1.0 | 33.9 | 50.6 | Full |
| Mobile, 390 px | 628 | 217.0 | 0.7 | 2.7 | 0.8 | 33.2 | 50.3 | Full |
| Compact, 320 px | 628 | 217.2 | 0.4 | 3.2 | 1.1 | 33.3 | 50.2 | Full |
| Plain, 7 sections | 11,310 | 220.3 | 0.7 | 1.0 | 0.2 | 33.9 | 50.5 | Local |
| Plain, 64 sections | 103,476 | 907.3 | 1.5 | 1.8 | 0.2 | 34.4 | 51.0 | Local |
| 250 sections with metrics and links | 20,028 | 318.1 | 0.9 | 63.3 | 5.1 | 110.2 | 112.9 | Full |
| Plain, 650 sections | 1,051,588 | 1,608.5 | 1.3 | 12.6 | 1.9 | 64.6 | 67.1 | Local |

Each burst produced one observed DOM update. Nine of 21 used the local path (42.9%). Twelve used full parsing (57.1%). This distribution depends on the seven test inputs. The earlier 1,204 ms result was a historical run. On this machine long textarea layout, the previous 850 ms delay and rebuilding all blocks contributed to latency. The default long-document editor now pages the input, coalesces edits for 24 ms and patches isolated Markdown. The preview still represents the entire document. Full parsing can occupy the main thread for more than 50 ms. Whole-file input mode, cross-block syntax and arbitrary cursor positions have no sub-300 ms guarantee.

The 1 MB editor's JS heap after the sequence was 46,001,771 → 31,005,450 bytes. Desktop was 10,272,155 → 11,217,909 bytes. These are point samples with uncontrolled garbage collection. The browser gate's coarse heap deltas often read zero. No peak process memory was measured. The uncompressed build changed from 7,575,529 to 7,592,872 bytes (+0.23%).

## Interaction, offline storage and conversion

- `npm run bench:interaction` exercised 16 widgets for 320 updates with layout reads. Median 0.7 → 0.6 ms, p95 1.4 → 1.5 ms. Interactive HTML opened offline with 16 inputs in 383.5 ms. The script-free snapshot opened in 390.1 ms.
- `node scripts/upgrade.mjs <old-dist>` updated a same-origin v0.7.0 installation. After upgrade Workbox held 13 entries (1,354,403 bytes) and the new runtime cache held 29 (710,678 bytes). Full download increased the latter to 308 (6,220,465 bytes). The previous cache was still present separately. Counts are response body bytes from Cache Storage, excluding metadata. The upgraded page reloaded offline.
- `npm run test:sdk` measured a cold subprocess writing three reports from Markdown, HTML and JSON in 2,612 ms. Conversion also exercised all five formats, rejected collisions and rendered outputs offline. Installation time is excluded.
