# Empiria evaluation

[Public check results and raw browser timings](cfb-v3.json) · [Method and scope](empiria.md)

CFB v3 is an additional regression suite. Run npm run cfb:v3. The public corpus consists of 18 synthetic checks, 25 separately stored synthetic holdout checks, three negative cases, three evidence conflicts and three boundaries. The first release run passed 52/52. The results test particular assertions, including exact label order, units, section exclusion and refusal of forged analysis. They cannot establish accuracy on arbitrary conversations. Undefined rates have null denominators. Private inputs and their results are excluded from the public JSON.

CFB v1 retained 19/19 synthetic recognition and round-trip results. The supplementary CommonMark projection matched 337/652 and the WildChat projection matched 2472/2476 text fields. These two measurements were unchanged from v0.6.0. CFB v2 retained its 101-step synthetic volume check. No original platform equivalence claim is made.

## Browser performance

Windows x64, AMD Ryzen 7 H 255, 22.8 GiB, Node v26.14.0, headless Chromium 161.0.8219.4. Production builds via Vite preview. npm run bench:gate alternates build order for five pairs. Each row reports the median of five three-run medians for parse plus render. The 10 KB target initially moved from 9.7 to 10.7 ms, slightly over the 10% limit. After filtering numeric candidates and avoiding unnecessary highlighter setup, the final gate was within the limit. Machine load varies.

| Target | Actual bytes | v0.6.0 ms | v0.7.0 ms | Change |
| --- | ---: | ---: | ---: | ---: |
| 10 KB | 14,322 | 11.7 | 10.9 | −6.8% |
| 100 KB | 104,889 | 46.6 | 45.4 | −2.6% |
| 1 MB | 1,048,876 | 405.3 | 421.9 | +4.1% |

npm run bench:editor injected six input events per burst. Three bursts per viewport or corpus resulted in one article replacement per burst. Median time through preview including debounce was 215 ms on desktop, 214 ms at 390 CSS px, 358 ms for 250 sections with metrics and links, and 1,204 ms for 1,051,588 bytes. The largest case still performs a full parse and render. Browser viewports do not cover physical keyboards or mobile OS behavior.

npm run bench:interaction measured 16 widgets. The update median increased from 0.5 to 1.0 ms and the 95th percentile increased from 0.8 to 2.5 ms in separate runs. Local build size increased from 7,547,084 to 7,575,529 bytes.
