export type Role = "user" | "assistant" | "system" | "tool" | "unknown";

export type SourceFormat =
  | "html-chatgpt"
  | "html-generic"
  | "markdown"
  | "plain"
  | "conversation-json";

export type DiagnosticSeverity = "info" | "warning" | "error";

export interface Diagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  detail?: string;
  count: number;
}

export type Align = "left" | "center" | "right" | null;

export interface TextInline {
  type: "text";
  value: string;
}

export interface StrongInline {
  type: "strong";
  children: Inline[];
}

export interface EmphasisInline {
  type: "emphasis";
  /** Explicit inline source. Older readers retain its children as emphasis. */
  citation?: true;
  children: Inline[];
}

export interface DeleteInline {
  type: "delete";
  children: Inline[];
}

export interface InlineCodeInline {
  type: "inlineCode";
  value: string;
}

export interface MathInline {
  type: "math";
  tex: string;
  fallback?: boolean;
}

export interface LinkInline {
  type: "link";
  href: string;
  title?: string;
  children: Inline[];
}

export interface ImageInline {
  type: "image";
  src: string;
  alt: string;
  title?: string;
  kind: ImageKind;
}

export type ImageKind = "remote" | "data" | "blocked";

export interface BreakInline {
  type: "break";
}

export interface SubInline {
  type: "sub";
  children: Inline[];
}

export interface SupInline {
  footnote?: string;
  type: "sup";
  children: Inline[];
}

export interface MarkInline {
  type: "mark";
  children: Inline[];
}

export interface KbdInline {
  type: "kbd";
  children: Inline[];
}

export interface AttachmentInline {
  type: "attachment";
  name: string;
  href?: string;
  available: boolean;
}

export type Inline =
  | TextInline
  | StrongInline
  | EmphasisInline
  | DeleteInline
  | InlineCodeInline
  | MathInline
  | LinkInline
  | ImageInline
  | BreakInline
  | SubInline
  | SupInline
  | MarkInline
  | KbdInline
  | AttachmentInline;

export interface ParagraphBlock {
  type: "paragraph";
  children: Inline[];
}

export interface HeadingBlock {
  type: "heading";
  level: 1 | 2 | 3 | 4 | 5 | 6;
  children: Inline[];
}

export interface ListItem {
  checked: boolean | null;
  blocks: Block[];
}

export interface ListBlock {
  type: "list";
  ordered: boolean;
  start: number;
  tight: boolean;
  items: ListItem[];
}

export interface BlockquoteBlock {
  footnote?: string;
  type: "blockquote";
  blocks: Block[];
}

export interface CodeBlock {
  type: "code";
  lang?: string;
  code: string;
  title?: string;
  highlight?: boolean;
}

export interface MathBlock {
  type: "math";
  tex: string;
  fallback?: boolean;
}

export interface TableCell {
  header: boolean;
  align: Align;
  colspan?: number;
  rowspan?: number;
  blocks: Block[];
}

export interface TableRow {
  header: boolean;
  cells: TableCell[];
}

export interface TableBlock {
  type: "table";
  align: Align[];
  rows: TableRow[];
}

export interface ThematicBreakBlock {
  type: "thematicBreak";
}

export interface MermaidBlock {
  type: "mermaid";
  code: string;
}

export const semanticKinds = [
  "metric", "grid", "comparison", "reference", "figure", "diagram",
  "chart", "bar", "stacked", "layers", "timeline", "columns", "snapshot", "details", "layout",
] as const;

export interface SemanticBlock {
  type: "semantic";
  kind: (typeof semanticKinds)[number];
  level: "exact" | "reconstructed" | "partial";
  rule: string;
  source: string;
  missing?: string;
  blocks: Block[];
  layout?: import("./layout").Layout;
  geometry?: string;
  interaction?: import("./interaction/runtime").Model;
}

export type Block =
  | SemanticBlock
  | ParagraphBlock
  | HeadingBlock
  | ListBlock
  | BlockquoteBlock
  | CodeBlock
  | MathBlock
  | TableBlock
  | ThematicBreakBlock
  | MermaidBlock;

export interface Message {
  id: string;
  role: Role;
  roleLabel?: string;
  blocks: Block[];
  collapsed?: boolean;
}

export interface RawInput {
  html: string;
  text: string;
}

export interface SourceInfo {
  format: SourceFormat;
  adapter: string;
  hasHtml: boolean;
  hasText: boolean;
  htmlChars: number;
  textChars: number;
  extractedAt: string;
  raw: RawInput;
}

export interface ConversationStats {
  messageCount: number;
  blockCount: number;
  charCount: number;
  wordCount: number;
  headingCount: number;
  codeBlockCount: number;
  mathCount: number;
  tableCount: number;
  mermaidCount: number;
  imageCount: number;
}

export interface Conversation {
  lineage?: import("./acquisition").SourceDocument["links"];
  irVersion: 1;
  title: string;
  source: SourceInfo;
  messages: Message[];
  stats: ConversationStats;
  diagnostics: Diagnostic[];
  createdAt: string;
}

export interface RawClipboardInput {
  html: string;
  text: string;
}

export interface ParseTimings {
  detectMs: number;
  parseMs: number;
  normalizeMs: number;
  totalMs: number;
}

export interface ParseResult {
  conversation: Conversation;
  timings: ParseTimings;
}

export interface RenderTimings {
  renderMs: number;
  totalMs: number;
  codeBlocksHighlighted: number;
  codeBlocksPlain: number;
  mermaidRendered: number;
  mermaidFailed: number;
  mathRendered: number;
}
