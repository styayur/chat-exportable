# CFB v2 and performance · 2026-12-21

[Raw metrics and failed case IDs](cfb-v2.json) · [CFB v1](veracity.md) · [Interaction rules](reanimation.md)

## Coverage

Run npm run cfb and npm run cfb:v2. Set CFB_SEED=107842838 to reproduce this v2 run. The script generates withheld coefficients and identifiers after implementation. The formula family is known, so this is a limited randomized holdout, not an independently curated blind assessment.

| Synthetic measurement | Passed / examined |
| --- | --- |
| Control kind, range and state, HTML formula binding | 3/3 each |
| Reconstructed two-parameter models and JSON round trips | 20/20 each |
| Boundaries and linked interior updates | 40/40 and 380/380 |
| Constant-volume path | 101/101 |
| Insufficient or inconsistent inputs rejected | 8/8 |
| Unsafe expressions rejected | 9/9 |
| Discrete playback including one unsampled state | 3/3 |

Maximum absolute error was 1.43e-14 or less. No false reconstruction in eight negatives. Run npm run build before npm run test:sampler and npm run test:e2e:built. The synthetic Chromium DOM sampler reads two manual-style states each for a range, switch and tabs. Browser tests exercise interactive and static files with networking disabled, exported slider position, JSON, Markdown, geometry, reset and inert hostile replay text. The extension popup itself is experimental.

CFB v1 gates remain unchanged. Recognition and JSON 19/19 each, text 10/10, roles 1/1, table 3/3, precision 13/13, loss 3/3, chart 6/6, math 4/4. External diagnostics use the previous pinned inputs. WildChat text in synthetic role wrappers yielded 2476/2476 message and role checks and 2472/2476 compact text matches across 496 distinct conversations. During development currency and template literals caused three additional failures. Narrower dollar delimiters restored baseline coverage.

CommonMark compact text stayed at 337/652. Spot checks of mismatches show three different causes. Examples 25 and 81 expose detection gaps for entities and Setext. Example 178 removes unsafe HTML. In 517 an image and link are blocked and alt text retained. Examples 4 and 5 count list markers absent from HTML textContent. Examples 43 and 50 similarly count rules. The comparison measures text projection and cannot establish structural conformance. No reclassification was used to increase the score.

Three private Markdown files were tested locally. The formula-bearing file rendered 5/5 before and after. The others contained no detected equations. No authorized platform DOM or original multi-state capture was available. The cell model is synthetic. Individual samples and screenshots remain private.

## Performance gate

Windows x64, AMD Ryzen 7 H 255, 22.8 GB, Node 26.14.0, Chromium 161.0.8219.4, Vite production preview. In the v0.6.0 checkout, run `npm run bench:gate -- PATH`, where `PATH` is the parent of the v0.5.0 `dist/` folder. Five paired browser runs alternate order. Each uses three iterations per input and reports the median parse plus render time. The gate fails if any median increases over 10%.

| UTF-8 bytes | v0.5.0 ms | v0.6.0 ms | Change |
| ---: | ---: | ---: | ---: |
| 14,322 | 11.2 | 9.8 | −12.5% |
| 104,889 | 45.3 | 45.2 | −0.2% |
| 1,048,876 | 416.2 | 425.2 | +2.2% |

The first pass on the smallest input increased from 10.7 to 11.8 ms (+10.28%). We narrowed candidate scans, avoided a document-wide sidebar selector and deferred initial section tracking to the next frame. Both series are retained. Short runs are sensitive to scheduling and these observations do not isolate individual changes.

npm run bench:rich measured 80 integral displays in 111.7 → 105.7 ms. npm run bench:interaction used 16 copies of the synthetic fixture. The old build renders only static text and 144 equations. The new build adds 16 interactive views. Browser startup to DOM content loaded took 78.4 → 82.5 ms. First visible document took 208 → 205.1 ms. Parse plus render took 52 → 60.7 ms. Sampled JS heap was 10,444,325 → 11,027,174 bytes. Archive HTML was 732,028 → 761,639 bytes and opened offline in 314.7 → 322 ms. Interactive HTML was 801,630 bytes and reopened in 336.9 ms. Across 320 synthetic input events, median synchronous update including layout was 0.5 ms and p95 was 1 ms. This excludes screen paint. Rich and interaction probes are single runs, separate from the static regression gate.
