interface ChatExportableState {
  hasConversation: boolean;
  format: string | null;
  adapter: string | null;
  renderMs: number | null;
  parseMs: number | null;
  codeBlocksHighlighted: number;
  codeBlocksPlain: number;
  mermaidRendered: number;
  mermaidFailed: number;
  mathRendered: number;
}

interface Window {
  __chatExportable: {
    version: string;
    getState: () => ChatExportableState;
  };
}
