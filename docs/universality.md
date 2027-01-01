# Universality · source, identity and transactions

This guide describes v0.8.0. [Consonance](consonance.md) added schema 4 and structured edits. Later versions introduced [opt-in original storage](workstation.md), [archive migration and paged reading](interoperability.md). See [current formats](formats.md) before implementing an importer.

## Capture and Source IR

The browser holds raw clipboard channels in memory. A raw download requires explicit confirmation. The pipeline checks input budgets before constructing a bounded tree using an inert DOM. Source IR consists of integer-addressed nodes with parent, previous sibling, tag, allowed attributes and text or line offset. HTML and plain-text spans share an index. This includes message roles, heading levels, safe hrefs, explicit chart markers, variable and unit labels, range values, ARIA and supported geometry attributes. The text index retains up to 32 candidates per key, with at most 40,000 HTML nodes and 80,000 combined nodes. Check the truncated flag and source-truncated diagnostic. A local index may contain sensitive text, including otherwise ignored nodes. Do not share it unredacted.

Detection chooses a channel. The HTML adapters share the parsed document with the indexer. The explicit turn adapter consumes Source IR roles and declines ambiguous or partial surfaces before converting blocks. ChatGPT role and turn selection still runs against the original DOM. Markdown goes through remark. Recovery inspects normalized candidates for quantities, groups, links and bounded models. Analysis matches exact URLs ahead of structural headings, exact text and nearby alternatives. Conflicting links are vetoed. A match weight reports evidence priority, with no statistical calibration. Document IR contains no UI objects. A weak association keeps capture evidence separate from exported JSON. Inspection, revision and export share this representation.

The [adapter declaration](../src/core/adapters/contract.ts) lists supported forms and limits. ChatGPT HTML can preserve explicit roles. Generic HTML supports observed structural hints such as user-query/model-response, data-role and data-author. Claude, Gemini and DeepSeek are experimental targets for these hints. An arbitrary class or a vendor name cannot certify the origin. Unknown wrappers retain the readable body. Plain text recognizes explicit dialogue markers outside fences. Generic Markdown handles inline links, TeX and supported declarations. JSON requires the project format and a known schema. The tests include synthetic DOM, plus a separately authorized local Markdown regression. No vendor-specific HTML success rate is known.

## Portable document draft 1

The reference implementation uses the existing chat-exportable/conversation envelope. schemaVersion 1 carries basic blocks, 2 adds semantic blocks and 3 supports Interaction IR v1. The optional conversation.identity object has independent version 1. Legacy imports allocate identities on first access. Keep the same envelope on export. parseConversationJson checks the shape, limits and version, then buildConversation normalizes messages, sanitizes URLs and recalculates statistics. Rebuild analysis, never trust an imported verification status. Unknown envelope and identity versions are rejected. Duplicate IDs are invalid. An incompatible shape discards the mapping with identity-reset. Imported numeric lineage is a claim about the previous capture. It does not authenticate offsets or imply that the importing device holds that capture.

| Field | Meaning |
| --- | --- |
| revision | Nonnegative local revision checked by every typed step |
| next | Monotone allocation counter in this document lineage |
| nodes | Ordered array of id, kind and up to eight source node numbers |
| id | Opaque document-local handle of the form n followed by a positive integer |
| kind | Message with role, block type, semantic kind, inline type, geometry or interaction |
| sources | Bounded original evidence addresses, empty when unknown |

Walk messages and blocks in preorder, then inline children or nested blocks in display order. Lists traverse items in order. Tables traverse rows then cells. Semantic nodes append interaction and geometry handles after children. The index locates a node in the current serialization only. A heading owns its section. A metric group owns its row paragraphs. Explicit links have inline handles. Unavailable attachments and diagrams remain distinguishable. Message.id, analysis positions and ce-h DOM anchors are compatibility addresses for a single projection. Use nodeEntries for persistent handles. The sequence is deterministic within a document. Do not compare handles across unrelated captures.

JSON preserves normalized nodes, model dependencies, revisions, source address hints, references and current control values. A consumer can compute the static snapshot with snapshot(model). Archived HTML contains snapshots with no runtime. Interactive HTML adds only the project reader under a per-file nonce. Source content never supplies script text. Working-copy history and raw inputs are omitted from portable output. Standalone Markdown carries presentation and supported declarations. Use JSON to retain live model state. The [SDK](sdk.md) provides the reference reader and writer.

## Document transactions

The [typed API](../src/core/transaction.ts) accepts a target id, base revision, origin (user or import) and one operation. The returned record has before, after, version, operation, affected handles, original source links and an ambiguity flag. Stale versions, unsupported targets and unsafe fields fail atomically. Structured edits revalidate normalized shapes and global budgets. The editor reparses source declarations for dependency changes. A plain structured operation that would split a formula from its model is rejected.

| Operation | Scope |
| --- | --- |
| insertNode | Supply the message handle as id and message, a zero-based index and a validated block. Copies allocate new handles. |
| deleteNode | Remove a top-level block, preserving nonempty messages. |
| moveNode | Place a block at its index after removal. With section true, include descendants up to the next peer heading. |
| splitNode, mergeNode | Split a plain paragraph at a UTF-16 boundary or merge with a named adjacent paragraph. The left side keeps its handle. |
| updateText, updateHeading | Edit plain text or change a heading level from 1 to 6. |
| updateMetric, updateReference | Check label, quantity or URL. Use an explicit HTTP(S) link for a manual source. |
| updateInteraction | Set validated control values and recompute linked outputs. Use the source editor to change a formula. |

createHistory retains up to 32 prior typed revisions and an independent initial snapshot. Undo, redo and reset advance the revision and preserve the allocation counter. The lightweight text editor stores bounded source and cursor history and reconciles accepted replaceSource edits. Its change record holds the replaced range and inserted text. It also restores revision snapshots on undo where available. The copied capture remains accessible in Raw.

Reconciliation first uses explicit step pairs and retained objects, then unique content within matched messages and sections. Heading levels and current slider values are excluded from matching signatures. A remaining local text pair must share sufficient boundary text. Unresolved duplicates receive new identities. A copied rich sidecar is cloned, and ambiguous changes raise edit-conflict. Converted drafts use ce-message boundaries and ce-node handles. Retain the ID line when correcting a citation. A ce-preserve fence can only restore an exact matching local legacy sidecar. An unknown fence remains readable code. A detached sidecar never reconstructs missing data.

## Incremental editing

The editor uses a 24 ms coalescing interval and waits for IME composition to end. Above 100,000 characters, or more than 800 lines in a document over 8,192 characters, a bounded textarea shows part of the source. Use Previous, Next and Edit all to navigate. The input window uses up to 24,000 UTF-16 units or about 240 lines with a preference for paragraph boundaries. The complete document still drives preview, comparison, search and export. Paging avoids Chromium textarea relayout costs observed during repeated insertion. It is possible to opt back into whole-file editing.

The local path verifies single-message Markdown, exact agreement between existing plain blocks and source segments, isolated headings and paragraphs, and at most eight changed old and new segments in total. It parses only the replacement with a temporary Markdown heading and updates statistics by subtraction and addition. It reuses unaffected nodes and splices rendered children, renumbering heading addresses. Full parsing handles fences, role changes, cross-block links, lists, tables, math, rich content and uncertain cases. Rendering checks abort signals and sequence numbers. Repeated code has a bounded cache of sanitized highlighting per render. No worker runs arbitrary content. The current locality proof covers a deliberately limited grammar. CPU work for full fallback remains synchronous.

The design draws on [ProseMirror transforms](https://prosemirror.net/docs/guide/#transform), [CodeMirror change coordinates](https://codemirror.net/examples/change/) and [Lezer fragment reuse](https://lezer.codemirror.net/docs/guide/#incremental-parsing). The deterministic property suite records a seed and exercises round trips, reversal and differential parsing. See [CFB v4](cfb-v4.md).

## Model and research limits

Use `alias x=r mm` to declare that x is the existing control r, whose declared unit must match. Unbound names, duplicate or conflicting aliases and failing observations are rejected. π and unshadowed pi are mathematical constants. Each output resolves a bounded acyclic expression. Static content is I0, a retained state I1, discrete sampled tuples I2 and explicit reconstruction I3. The implementation never assigns I4. Finite states cannot certify an entire function. Unknown tuples remain unsampled. A scientific text missing complete declarations stays static. User revisions are visible in diagnostics.

A separate [metadata experiment](sdk.md) builds minimal requests for [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and [DataCite](https://support.datacite.org/docs/api) and checks imported metadata locally. There is no downstream call. Candidate search, style rendering (GB/T 7714, APA, IEEE) and automatic bibliography completion remain open. A learned ranker was deferred because the available Markdown samples cannot establish independent transfer to platform DOM. The shipped scorer uses deterministic evidence. No remote inference service or model weights are loaded.
