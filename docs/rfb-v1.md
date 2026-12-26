# Reading Fidelity Benchmark v1

RFB complements CFB v1–v7. Run `npm run rfb` and, after the production build, `npm run test:e2e:built -- tests/e2e/rfb.spec.ts`. The HTML/Markdown/JSON paths and DOCX XML are asserted separately. The SHA-256 in the fixture manifest freezes the UTF-8, LF-terminated public panel. Five synthetic cases cover a field journal, museum, research citations, plain source list and laboratory. Synthetic inputs have null capture dates. Local evidence stays outside the repository. This development panel does not estimate generalization.

Every applicable assertion is mandatory. Each unit below passes only if **all** its predicates hold. A missing input, missing browser or skipped check has no successful result. A warning is acceptable only with the required content, scope and uncertainty. No aggregate score can compensate for a failure.

| Dimension | Denominator and scope | Failure condition |
| --- | --- | --- |
| Content | The five ordered token lists, checked in plain IR text, Markdown, archive body and Word text | A required token is missing, duplicated or altered. Header chrome is excluded. |
| Hierarchy | The field and museum trees, plus Word heading/list definitions in museum | A required heading, caption, status, list or native table is flattened. |
| Containers | Two explicit parent/child oracles in field and museum | A row, column, card, grid item or unknown owner is lost or escapes its parent. |
| Order and ownership | Each adjacent token pair per output in the five lists and both subtree oracles | Inversion, cross-parent movement or implicit connection. |
| Source fidelity | All expected link sets in five DOCX files and research archive, plus the six grouped sources in research/plain | A new destination, lost link, unsafe URL, incorrect total or attribution to an unrelated neighbour. |
| Missing evidence | Six grouped sources in the two source cases, two inline and two explicit edge cases | Wrong missing count, invented link or missing unresolved state. |
| Isolation | All five cases, archived legacy chrome, imported metadata and a hidden-payload negative | Generated diagnostics in reading text, leaked hidden data, loss of identical author text or untraceable failures. |
| Formats | Five JSON round trips and five independent DOCX part parses plus reading checks above | Message mismatch, invalid XML, wrong package parts, inconsistent order or lost list/table semantics. |
| Unknown components | One future component with two visible children and one hidden child | Wrong group, missing partial status, missing component-unknown or hidden text promoted. |
| Layout and access | Four simulated width/theme/language combinations per browser, one download per browser, print and visual review | Page/group overflow over 1 px, connector overlap, short reference ≥58 px, missing focus/keyboard disclosure, wrong locale, missing source data, unexpected request or failed download. |

Additional tests exercise the sample digest, original author wording, repeated versus solitary figures, typed inline citations, safe export links and title deduplication. The visual comparison uses a combined synthetic document, before and after PNGs and Chromium PDF output. Private replays use locally frozen original bytes, compare actual archive link sets and warning text, and check label counts and structural ownership without publishing the material. Manual device and independent human review are separate from these automated checks.
