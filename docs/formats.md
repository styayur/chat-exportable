# Formats

[工作台与版本演进](workstation.md) · Source IR (evidence.ts) → reconstruction.ts / interaction → normalized Semantic IR → draft.ts / transaction.ts → render / export. Captured input, user revisions and derived analysis have separate lifetimes. JSON v1–4 carries normalized content, optional node identities and diagnostics. It excludes raw source. Both directions enforce the same 16,000,000 UTF-16 unit JSON limit, independently of text (2M) and HTML (4M).

## Input formats

| Format | Detected by | Adapter | Notes |
| --- | --- | --- | --- |
| ChatGPT clipboard HTML | `data-message-author-role`, `data-message-id`, `conversation-turn` test ids, `.markdown` class | `chatgpt-html` | Explicit role/turn extraction first; never infers roles when evidence is missing |
| Generic HTML | substantive HTML tags in clipboard HTML without ChatGPT markers | `generic-html` | Single `unknown`-role message; structure preserved |
| Markdown | fenced code, headings, lists, quotes, tables, math, emphasis, links, inline code, rules (only when neither substantive HTML nor explicit role markers take precedence) | `markdown` | GFM + math via unified/remark |
| Plain dialogue | explicit role markers at line start outside code fences (`你说：`, `ChatGPT 说：`, `用户：`, `助手：`, `系统：`, `You said:`, `ChatGPT said:`, `User:`, `Assistant:`, `System:`, `Tool:`) | `plain-dialogue` | Preamble before first marker is preserved as `unknown`; pseudo markers inside fences are not split |
| Plain text | fallback when no HTML/HTML-less Markdown/role markers | `plain-text` | Paragraphs + hard line breaks preserved literally |
| Conversation JSON | top-level `format: "chat-exportable/conversation"` in pasted plain text | `conversation-json` | Validated strictly and re-normalized; unsafe URLs stripped |

## Conversation IR (`ConversationExport`)

All four JSON envelopes use version 1 of the intermediate representation (IR). The exporter selects the schema based on document content.

- **1** covers simple messages.
- **2** adds recursive `semantic` blocks with `kind`, `level`, versioned `rule`, `source`, child `blocks`, an optional `missing` reason and optional geometry. See [recovery and fallbacks](veracity.md).
- **3** carries [basic interactive models](reanimation.md).
- **4** covers [structured layouts and components](consonance.md), hypotheses and extended control or output metadata such as labels and precision.

Schema 1 example

```json
{
  "format": "chat-exportable/conversation",
  "schemaVersion": 1,
  "exportedAt": "2026-12-21T00:00:00.000Z",
  "conversation": {
    "irVersion": 1,
    "title": "…",
    "source": {
      "format": "html-chatgpt",
      "adapter": "chatgpt-html",
      "hasHtml": true,
      "hasText": false,
      "htmlChars": 1234,
      "textChars": 0,
      "extractedAt": "2026-12-21T00:00:00.000Z"
    },
    "messages": [
      {
        "id": "m1",
        "role": "user",
        "blocks": [{ "type": "paragraph", "children": [{ "type": "text", "value": "…" }] }]
      }
    ],
    "stats": {
      "messageCount": 1,
      "blockCount": 1,
      "charCount": 1,
      "wordCount": 1,
      "headingCount": 0,
      "codeBlockCount": 0,
      "mathCount": 0,
      "tableCount": 0,
      "mermaidCount": 0,
      "imageCount": 0
    },
    "diagnostics": [],
    "createdAt": "2026-12-21T00:00:00.000Z"
  }
}
```

- Raw clipboard HTML/text is intentionally **excluded** from JSON exports.
- Roles: `user`, `assistant`, `system`, `tool`, `unknown`; `roleLabel` optionally preserves an explicit unknown label.
- Inline nodes: `text`, `strong`, `emphasis`, `delete`, `inlineCode`, `math` (`tex`, optional `fallback`), `link` (`href`, optional `title`), `image` (`src`, `alt`, optional `title`, `kind`: `remote|data|blocked`), `break`, `sub`, `sup`, `mark`, `kbd`, `attachment` (`name`, optional `href`, `available`).
- Block nodes include nested semantic groups with explicit layout, geometry and validated interaction models as well as `paragraph`, `heading` (1–6), `list` (`ordered`, `start`, `tight`, items with `checked: true|false|null`), `blockquote`, `code` (`lang?`, `title?`, `code`, `highlight?`), `math`, `table` (per-column `align`, rows with header flag and cells supporting `colspan`/`rowspan`/alignment), `thematicBreak`, `mermaid`.
- Import validation rejects malformed JSON, wrong schema versions, unknown block/inline types, out-of-range heading levels, and invalid roles/formats with a descriptive error.

## Export formats

### Self-contained archive HTML

- Single `.html` file with inline `<style>` (tokens + document typography + conditional KaTeX CSS with embedded `data:` fonts).
- No `<script>`, no event handler attributes, no forms, no `<link>`, no external subresources.
- CSP meta: `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`; also `referrer: no-referrer`.
- Raster `data:` images (PNG/JPEG/GIF/WebP/AVIF) are embedded; remote images become visible placeholders with URL metadata; blocked images become placeholders; unavailable attachments are named and marked unavailable.
- Highlighted code uses inline Shiki CSS variables (dual light/dark themes) with **no** external stylesheet.
- Mermaid diagrams embed sanitized SVG; failed diagrams show the preserved Mermaid source.
- Math uses KaTeX HTML + MathML output with embedded KaTeX fonts.
- Export metadata: `meta[name="generator"]` and `meta[name="chat-exportable-export"]` (`chat-exportable/offline-html`).
- An export-time DOM audit (`assertSafeExportTree`) throws if any unsafe element/attribute/URL appears.

### Interactive HTML

When a supported interaction is available, you can export an offline page with the [built-in reader](reanimation.md). Its content security policy allows a single script with a matching nonce. Use archive HTML for a script-free copy.

### Markdown

- Multi-message conversations use `**Role**` sections separated by `---`.
- Single-message conversations export block content directly (no role heading).
- Math: inline `$…$`, display `$$ … $$`; code fences sized to avoid collision with backticks; tables with GFM alignment; task list checkboxes; blockquotes prefixed.
- Images: embedded/remote images as `![alt](url "title")`; blocked images as alt text. Attachments: available ones as links, unavailable ones as filenames in inline code. Other viewers may load remote images automatically.
- Text is escaped for Markdown. Layout and interaction state can be lost on re-import. For continued editing, save JSON.

### JSON

Paste or open exported JSON to continue editing. The exporter switches to compact output when the indented version reaches 2,000,000 UTF-16 code units. The final size check includes the trailing newline.

### Archives and publications

[CEA](cea.md) packages a document with optional originals and attachments. The ZIP bundle combines HTML, Markdown and assets. Word and experimental EPUB 3 output have [format-specific limits](interoperability.md).

### PDF (print)

- No server-side generator. Print dialog → “Save as PDF”.
- Print CSS: page margins, break-inside avoidance for code/table/quote/math blocks, table wrapping, long code wrapping, background/color preservation (`print-color-adjust: exact`), hidden app chrome, expanded collapsed messages, hidden image-load buttons.

## Limits (defaults)

| Limit | Value |
| --- | --- |
| Clipboard HTML chars | 4,000,000 |
| Clipboard text chars | 2,000,000 |
| Conversation JSON (UTF-16 code units / nodes) | 16,000,000 / 1,000,000 |
| Messages | 1,500 |
| Blocks | 40,000 |
| Table cells | 20,000 |
| Nesting depth | 48 |
| DOM depth | 128 |
| colspan / rowspan caps | 200 / 2,000 |
| Formula chars / count | 6,000 / 400 |
| Mermaid chars / count | 20,000 / 24 |
| Highlighted code block chars / total | 50,000 / 350,000 |
| Data image chars | 2,500,000 |
| Rendered SVG chars | 1,500,000 |
| Search hits | 500 |
| Legacy localStorage only | 40 / 2,500,000 characters. IndexedDB uses browser quota. |

## Identity and migration

Schemas 1–4 accept an optional independently versioned identity table. Never use an array index as a durable ID. Older exports are migrated on first access. See [portable document draft 1](universality.md).

## Workstation formats

See [CEA 1](cea.md) and [source matrix](workstation.md). The optional lineage array stores source message IDs, parent IDs when present and explicit selected branch flags. Optional footnote markers on sup and blockquote preserve Markdown notes. The .cebackup STORE container holds library.json, its SHA256 and numbered records/1.cea, records/2.cea and so on. Library metadata references revisions by array order and SHA-256. Restoring validates the full set before inserting fresh records. The backup includes saved versions and trash. Batch export includes selected latest versions only. Neither includes unsaved drafts.
