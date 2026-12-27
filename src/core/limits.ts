export const LIMITS = {
  maxHtmlChars: 4_000_000,
  maxTextChars: 2_000_000,
  maxJsonChars: 16_000_000,
  maxJsonNodes: 1_000_000,
  maxFileBytes: 48_000_000,
  maxQueueFiles: 100,
  maxQueueBytes: 128_000_000,
  maxAssetBytes: 12_000_000,
  maxArchiveBytes: 64_000_000,
  maxArchiveEntries: 256,
  maxMessages: 1_500,
  maxBlocks: 40_000,
  maxTableCells: 20_000,
  maxNestingDepth: 48,
  maxDomDepth: 128,
  maxColspan: 200,
  maxRowspan: 2_000,
  maxDiagnosticDetail: 240,
  maxDataImageChars: 2_500_000,
  maxMathFormulas: 400,
  maxMathChars: 6_000,
  maxMermaidDiagrams: 24,
  maxMermaidChars: 20_000,
  maxHighlightBlockChars: 50_000,
  maxHighlightTotalChars: 350_000,
  maxSearchHits: 500,
  maxLocalSessions: 40,
  maxLocalStorageChars: 2_500_000,
  maxRenderedSvgChars: 1_500_000,
  maxPdfExportHint: 2_000_000,
} as const;

export class InputLimitError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InputLimitError";
    this.code = code;
  }
}
