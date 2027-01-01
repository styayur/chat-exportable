# Consonance performance · 2026-12-26

[Raw synthetic measurements](performance-v0.9.0.json) include both builds, first standalone passes, paired results, response samples and offline cache counts. Windows x64, AMD Ryzen 7 H 255, 22.8 GiB, Node v26.14.0, Playwright Chromium 161.0.8219.4. Both local production builds used the locked dependencies. Shared system load varied. The results characterize these runs only.

From a v0.9.0 checkout, run `npm run bench:gate -- BASE` and `npm run bench:revision -- BASE`. Replace `BASE` with the directory containing the v0.8.0 `dist/` folder. Both alternate order over five pairs. Times are medians of the per-run three-sample medians, in ms. Processing uses parse plus render time. Editing measures input through preview readiness, including coalescing and frame scheduling.

| Target | v0.8.0 | v0.9.0 | Change |
| --- | ---: | ---: | ---: |
| 10 KB | 10.6 | 9.7 | −8.5% |
| 100 KB | 44.3 | 37.5 | −15.3% |
| 1 MB | 354.0 | 347.3 | −1.9% |
| Paged input | 48.0 | 50.2 | +4.6% |
| Whole input | 513.3 | 506.1 | −1.4% |
| Metrics and references | 107.8 | 113.7 | +5.5% |
| Mixed closed blocks | 169.8 | 112.9 | −33.5% |

The first standalone bench:editor medians for metrics and large documents were slower by more than 10%. The five-pair tests above did not reproduce a sustained increase above 10%. The mixed input uses a repeated code, math and emphasis section. The change inserts an isolated heading. Whole-file editing can still exceed half a second.

npm run bench:rich adds 1,000 cards and 30 independent forms. On v0.9.0 they took 39.0 + 6.9 and 7.6 + 5.8 ms to parse and render respectively. Static archive download took 237.5 and 153.0 ms including the menu. Earlier builds flattened these inputs, so their timings in oldRichSameCases do not measure equivalent output. The sampled maximum JS heap across the new rich cases was 17,076,026 bytes. This is a sampled high-water observation, not a process-wide peak. npm run bench:interaction measured 2.2 ms at p95 for the synthetic slider. npm run bench measured a production tree of 7.28 MiB versus 7.24 MiB. See the raw records for startup, response and export observations.
