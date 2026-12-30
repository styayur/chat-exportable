import type { Diagnostic } from "../core/types";

export type Locale = "zh" | "en";

export interface UiStrings {
  skipLink: string;
  infoButton: string;
  brandHome: string;
  statusLocal: string;
  statusOfflineReady: string;

  emptyKicker: string;
  emptyLead: string;
  emptyHint: string;
  pasteButton: string;
  emptyPrivacy: string;
  emptyManual: string;
  emptySessions: string;
  emptyErrorTitle: string;
  emptyErrorHint: string;

  toc: string;
  search: string;
  export: string;
  more: string;
  tabRendered: string;
  tabRaw: string;
  viewLabel: string;
  rawPlain: string;
  rawHtml: string;
  copyRaw: string;
  rawHtmlEmpty: string;
  rawTextEmpty: string;
  footerReplaceNote: string;
  replaceButton: string;

  metaSource: string;
  metaMessages: (count: number) => string;
  metaTime: string;
  metaChars: (count: number) => string;
  metaWords: (count: number) => string;
  untitled: string;
  formatNames: Record<string, string>;

  searchPlaceholder: string;
  searchPrev: string;
  searchNext: string;
  searchClose: string;
  searchCount: (current: number, total: number) => string;
  searchNoResults: string;

  menuIr: string;
  menuCopyMarkdown: string;
  menuCopyText: string;
  menuSaveLocal: string;
  menuSessions: string;
  menuPrint: string;
  menuClear: string;

  exportHtml: string;
  exportHtmlHint: string;
  exportMarkdown: string;
  exportMarkdownHint: string;
  exportDocxHint: string;
  exportJson: string;
  exportJsonHint: string;
  exportPdf: string;
  exportPdfHint: string;
  exportCopyMarkdown: string;

  dialogClose: string;
  tocTitle: string;
  tocEmpty: string;
  tocNoHeadings: string;

  infoTitle: string;
  infoTabGuide: string;
  infoTabDiagnostics: string;
  infoTabAbout: string;
  guideLead: string;
  guideSteps: string[];
  guideKeyboardTitle: string;
  guideKeyboard: string[];
  guidePrivacyTitle: string;
  guidePrivacy: string[];
  diagSource: string;
  diagAdapter: string;
  diagDetection: string;
  diagTimings: string;
  diagParseMs: (value: string) => string;
  diagRenderMs: (value: string) => string;
  diagTotalMs: (value: string) => string;
  diagParseIssues: string;
  diagRenderIssues: string;
  diagNoIssues: string;
  diagStats: string;
  diagCopy: string;
  diagCopied: string;
  diagNotAvailable: string;
  aboutLead: string;
  aboutVersion: string;
  aboutPrivacyTitle: string;
  aboutPrivacy: string[];
  aboutLanguage: string;
  aboutLocalData: string;
  aboutLocalDataNote: string;
  aboutDeleteLocal: string;
  aboutDeletedLocal: string;
  aboutRepo: string;
  aboutLicense: string;
  aboutOfflineReady: string;
  aboutOfflinePending: string;

  pasteDialogTitle: string;
  pasteDialogDescription: string;
  pasteDialogLabel: string;
  pasteDialogPlaceholder: string;
  pasteDialogLoad: string;
  pasteDialogCancel: string;

  confirmTitle: string;
  confirmClear: string;
  confirmDeleteSession: string;
  confirmDeleteAll: string;
  confirmOk: string;
  confirmCancel: string;

  sessionsTitle: string;
  sessionsEmpty: string;
  sessionsOpen: string;
  sessionsDelete: string;
  sessionsDeleteAll: string;
  sessionsSavedAt: string;
  sessionsMeta: (format: string, count: number, time: string) => string;
  sessionsLocalNote: string;
  sessionsRestoreNote: string;
  sessionsQuota: string;

  irTitle: string;
  irDescription: string;
  irCopy: string;

  toastCopied: string;
  toastCopiedMessage: string;
  toastSaved: string;
  toastSaveFailed: string;
  toastDeleted: string;
  toastAllDeleted: string;
  toastExportedHtml: string;
  toastExportedMarkdown: string;
  toastExportedJson: string;
  toastExportFailed: string;
  toastCopyFailed: string;
  toastCleared: string;
  toastLoaded: string;
  toastClipboardUnavailable: string;
  toastEmptyPaste: string;
  toastPrintHint: string;
  toastPrintLarge: string;
  toastRestoredNoHtml: string;
  toastImageFailed: string;
  toastLocalUnavailable: string;
  toastNoMarkdown: string;
  toastPwaReady: string;

  errorPrefix: string;
  errorEmpty: string;
  errorTooLarge: string;
  errorGeneric: string;
}

const ZH: UiStrings = {
  skipLink: "跳到主要内容",
  infoButton: "使用说明与关于",
  brandHome: "chat-exportable 首页",
  statusLocal: "本地处理 · 不上传",
  statusOfflineReady: "本地处理 · 基础离线就绪",

  emptyKicker: "粘贴即读",
  emptyLead: "把 AI 对话，变成一份清晰的文档。",
  emptyHint: "在任意页面复制内容后，直接按 Ctrl / ⌘ + V，或点击下方按钮。",
  pasteButton: "从剪贴板粘贴",
  emptyPrivacy: "所有解析都在当前浏览器中完成，内容不会上传。",
  emptyManual: "手动粘贴文本",
  emptySessions: "本地记录",
  emptyErrorTitle: "无法读取这段内容",
  emptyErrorHint: "请检查后重试，或换一段内容粘贴。",

  toc: "目录",
  search: "搜索",
  export: "导出",
  more: "更多操作",
  tabRendered: "阅读",
  tabRaw: "原文",
  viewLabel: "视图切换",
  rawPlain: "纯文本",
  rawHtml: "剪贴板 HTML",
  copyRaw: "复制当前原文",
  rawHtmlEmpty: "当前内容没有可显示的剪贴板 HTML（从本地记录恢复时也不会保留原始 HTML）。",
  rawTextEmpty: "没有可显示的原文。",
  footerReplaceNote: "粘贴新内容即可替换当前文档",
  replaceButton: "粘贴并替换",

  metaSource: "来源",
  metaMessages: (count: number) => `${count} 条消息`,
  metaTime: "解析",
  metaChars: (count: number) => `${count} 字符`,
  metaWords: (count: number) => `${count} 字词`,
  untitled: "未命名对话",
  formatNames: {
    "html-chatgpt": "ChatGPT 复制内容",
    "html-generic": "HTML",
    markdown: "Markdown",
    plain: "纯文本",
    "conversation-json": "结构化 JSON",
  },

  searchPlaceholder: "在当前文档中搜索…",
  searchPrev: "上一处",
  searchNext: "下一处",
  searchClose: "关闭搜索",
  searchCount: (current: number, total: number) => `${current} / ${total}`,
  searchNoResults: "没有匹配结果",

  menuIr: "查看解析结果（IR）",
  menuCopyMarkdown: "复制 Markdown",
  menuCopyText: "复制纯文本",
  menuSaveLocal: "保存到本地",
  menuSessions: "本地记录",
  menuPrint: "打印 / 另存为 PDF",
  menuClear: "清除当前内容",

  exportHtml: "自包含 HTML（离线）",
  exportHtmlHint: "样式、公式字体、图表全部内嵌，无脚本、无外部请求",
  exportMarkdown: "Markdown（.md）",
  exportMarkdownHint: "标准 Markdown，可回到任意编辑器继续使用",
  exportDocxHint: "保留标题、分组、表格和列表",
  exportJson: "结构化 JSON（.json）",
  exportJsonHint: "完整对话 IR，适合重新导入或程序处理",
  exportPdf: "PDF（浏览器打印）",
  exportPdfHint: "针对纸张优化分页与代码换行，在打印对话框中选择“另存为 PDF”",
  exportCopyMarkdown: "复制 Markdown",

  dialogClose: "关闭",
  tocTitle: "目录",
  tocEmpty: "当前文档没有标题。",
  tocNoHeadings: "还可以按需切换视图或导出。",

  infoTitle: "使用说明与关于",
  infoTabGuide: "使用",
  infoTabDiagnostics: "诊断",
  infoTabAbout: "关于",
  guideLead: "粘贴从 ChatGPT 等页面复制的对话，检查消息顺序和格式，再导出一份可离线阅读的文档。",
  guideSteps: [
    "在 ChatGPT 等页面选中回复或整段对话并复制。",
    "回到这里直接按 Ctrl / ⌘ + V，或点击空状态中的“从剪贴板粘贴”。",
    "粘贴后进入阅读视图；右上角可打开目录、搜索、导出或更多操作。",
    "点击“原文”查看剪贴板纯文本与 HTML；点击“导出”生成离线 HTML、Markdown、JSON 或 PDF。",
  ],
  guideKeyboardTitle: "键盘与快捷操作",
  guideKeyboard: [
    "任何时候按 Ctrl / ⌘ + V：粘贴并解析剪贴板内容（输入框内除外）。",
    "Ctrl / ⌘ + F：在文档内搜索。",
    "搜索框中 Enter / Shift + Enter：下一处 / 上一处；Esc 关闭搜索。",
    "Esc：关闭当前对话框或菜单。",
  ],
  guidePrivacyTitle: "隐私与安全",
  guidePrivacy: [
    "没有账号、后端或统计脚本；对话内容只在本机浏览器内存与（可选）本地存储中处理。",
    "粘贴内容一律视为不可信输入：不执行其中的脚本，过滤危险链接、事件属性与恶意 SVG。",
    "外部图片默认不加载，必须由你主动点击“加载图片”；离线导出文件不会发起任何外部请求。",
  ],
  diagSource: "来源格式",
  diagAdapter: "解析适配器",
  diagDetection: "检测依据",
  diagTimings: "处理耗时",
  diagParseMs: (value: string) => `解析 ${value} ms`,
  diagRenderMs: (value: string) => `渲染 ${value} ms`,
  diagTotalMs: (value: string) => `总计 ${value} ms`,
  diagParseIssues: "解析与规范化记录",
  diagRenderIssues: "渲染记录",
  diagNoIssues: "没有需要说明的修复或降级。",
  diagStats: "结构统计",
  diagCopy: "复制诊断 JSON",
  diagCopied: "已复制诊断信息",
  diagNotAvailable: "尚未解析任何内容。",
  aboutLead: "粘贴一条回答或整段对话，核对内容，再导出一份可离线阅读的副本。",
  aboutVersion: "版本",
  aboutPrivacyTitle: "离线与隐私",
  aboutPrivacy: [
    "对话在浏览器中解析。选择“加载图片”或打开外部链接会访问对应的网站。",
    "归档 HTML 不含脚本。交互 HTML 仅运行内置阅读器，断网可用。",
    "应用缓存后可以离线打开。清除站点数据前，请先备份已保存的对话。",
  ],
  aboutLanguage: "界面语言",
  aboutLocalData: "本地数据",
  aboutLocalDataNote: "“保存到本地”会把当前解析结果写入浏览器 IndexedDB，仅用于当前浏览器与站点地址。",
  aboutDeleteLocal: "删除全部本地记录",
  aboutDeletedLocal: "本地记录已删除",
  aboutRepo: "GitHub 仓库与反馈",
  aboutLicense: "AGPL-3.0-only",
  aboutOfflineReady: "基础离线就绪",
  aboutOfflinePending: "离线缓存：准备中（首次访问联网加载后可用）",

  pasteDialogTitle: "手动粘贴",
  pasteDialogDescription: "请把复制的内容粘贴到下方文本框，然后点击“载入”。",
  pasteDialogLabel: "粘贴内容",
  pasteDialogPlaceholder: "在此按 Ctrl / ⌘ + V 粘贴 Markdown、纯文本或 HTML…",
  pasteDialogLoad: "载入",
  pasteDialogCancel: "取消",

  confirmTitle: "请确认",
  confirmClear: "清除当前内容？",
  confirmDeleteSession: "删除这条本地记录？",
  confirmDeleteAll: "将全部本地记录移入回收站？",
  confirmOk: "确认",
  confirmCancel: "取消",

  sessionsTitle: "本地记录",
  sessionsEmpty: "还没有保存的记录。在“更多”菜单中选择“保存到本地”。",
  sessionsOpen: "打开",
  sessionsDelete: "删除",
  sessionsDeleteAll: "删除全部",
  sessionsSavedAt: "保存于",
  sessionsMeta: (format: string, count: number, time: string) => `${format} · ${count} 条消息 · ${time}`,
  sessionsLocalNote: "记录仅保存在当前浏览器的 IndexedDB 中，不会同步到任何服务器。",
  sessionsRestoreNote: "从本地记录恢复时只包含解析后的对话内容；原始剪贴板 HTML 不再保留。",
  sessionsQuota: "本地存储空间不足，请先删除部分记录。",

  irTitle: "解析结果（Conversation IR）",
  irDescription: "以下为规范化后的对话中间表示，已去除原始剪贴板输入，可用于导入或程序处理。",
  irCopy: "复制 IR JSON",

  toastCopied: "已复制",
  toastCopiedMessage: "已复制这条消息的 Markdown",
  toastSaved: "已保存到本地",
  toastSaveFailed: "保存失败。请检查浏览器的站点存储权限和剩余空间。",
  toastDeleted: "已删除本地记录",
  toastAllDeleted: "已删除全部本地记录",
  toastExportedHtml: "已导出自包含离线 HTML",
  toastExportedMarkdown: "已导出 Markdown",
  toastExportedJson: "已导出结构化 JSON",
  toastExportFailed: "导出失败",
  toastCopyFailed: "复制失败。请检查剪贴板权限后重试。",
  toastCleared: "已清除当前内容",
  toastLoaded: "已载入并解析",
  toastClipboardUnavailable: "无法直接读取剪贴板，请手动粘贴",
  toastEmptyPaste: "剪贴板中没有可解析的文本",
  toastPrintHint: "已在打印对话框中打开“另存为 PDF”",
  toastPrintLarge: "文档较大，打印或生成 PDF 可能需要较长时间",
  toastRestoredNoHtml: "已打开本地记录。记录中不含原始剪贴板 HTML。",
  toastImageFailed: "无法加载图片。请检查链接和网络后重试。",
  toastLocalUnavailable: "当前浏览器不支持本地存储",
  toastNoMarkdown: "当前没有可复制的内容",
  toastPwaReady: "离线缓存已就绪，可断网使用",

  errorPrefix: "解析失败",
  errorEmpty: "没有可解析的内容，请检查剪贴板或输入。",
  errorTooLarge: "输入过大，超出本工具的本地处理上限。请分段复制或精简后再试。",
  errorGeneric: "无法解析这段内容。请尝试粘贴纯文本或缩短选段。",
};

const EN: UiStrings = {
  skipLink: "Skip to main content",
  infoButton: "Guide and about",
  brandHome: "chat-exportable home",
  statusLocal: "Processed locally · Never uploaded",
  statusOfflineReady: "Processed locally · Offline ready (basic)",

  emptyKicker: "Paste to read",
  emptyLead: "Turn an AI conversation into a clean document.",
  emptyHint: "Copy from any page, then press Ctrl / ⌘ + V right here, or use the button below.",
  pasteButton: "Paste from clipboard",
  emptyPrivacy: "Everything is parsed in this browser. Nothing is uploaded.",
  emptyManual: "Paste manually",
  emptySessions: "Local records",
  emptyErrorTitle: "Could not read that content",
  emptyErrorHint: "Check the content and try again, or paste something else.",

  toc: "Contents",
  search: "Search",
  export: "Export",
  more: "More actions",
  tabRendered: "Reading",
  tabRaw: "Raw",
  viewLabel: "View",
  rawPlain: "Plain text",
  rawHtml: "Clipboard HTML",
  copyRaw: "Copy current raw text",
  rawHtmlEmpty: "No clipboard HTML is available for this document (restored local records do not keep the original HTML).",
  rawTextEmpty: "No raw text to show.",
  footerReplaceNote: "Paste new content to replace this document",
  replaceButton: "Paste and replace",

  metaSource: "Source",
  metaMessages: (count: number) => `${count} ${count === 1 ? "message" : "messages"}`,
  metaTime: "Parsed",
  metaChars: (count: number) => `${count} chars`,
  metaWords: (count: number) => `${count} words`,
  untitled: "Untitled conversation",
  formatNames: {
    "html-chatgpt": "ChatGPT clipboard",
    "html-generic": "HTML",
    markdown: "Markdown",
    plain: "Plain text",
    "conversation-json": "Structured JSON",
  },

  searchPlaceholder: "Search in this document…",
  searchPrev: "Previous match",
  searchNext: "Next match",
  searchClose: "Close search",
  searchCount: (current: number, total: number) => `${current} / ${total}`,
  searchNoResults: "No matches",

  menuIr: "View parsed IR",
  menuCopyMarkdown: "Copy Markdown",
  menuCopyText: "Copy plain text",
  menuSaveLocal: "Save to this browser",
  menuSessions: "Local records",
  menuPrint: "Print / Save as PDF",
  menuClear: "Clear current content",

  exportHtml: "Self-contained HTML (offline)",
  exportHtmlHint: "Styles, math fonts, and diagrams embedded. No scripts, no external requests",
  exportMarkdown: "Markdown (.md)",
  exportMarkdownHint: "Standard Markdown for any editor",
  exportDocxHint: "Headings, groups, tables and lists",
  exportJson: "Structured JSON (.json)",
  exportJsonHint: "Full conversation IR for re-import or programmatic use",
  exportPdf: "PDF (browser print)",
  exportPdfHint: "Paper-aware pagination and code wrapping. Choose “Save as PDF” in the print dialog",
  exportCopyMarkdown: "Copy Markdown",

  dialogClose: "Close",
  tocTitle: "Contents",
  tocEmpty: "This document has no headings.",
  tocNoHeadings: "You can still switch views or export from the top bar.",

  infoTitle: "Guide and about",
  infoTabGuide: "Guide",
  infoTabDiagnostics: "Diagnostics",
  infoTabAbout: "About",
  guideLead: "Paste a conversation from ChatGPT or another page. Check the message order and formatting before exporting a copy to read offline.",
  guideSteps: [
    "Select a reply or a whole conversation in ChatGPT and copy it.",
    "Return here and press Ctrl / ⌘ + V, or use “Paste from clipboard” on the start screen.",
    "The reading view opens. Use the top-right actions for contents, search, export, and more.",
    "Open “Raw” to inspect clipboard plain text and HTML; use “Export” for offline HTML, Markdown, JSON, or PDF.",
  ],
  guideKeyboardTitle: "Keyboard shortcuts",
  guideKeyboard: [
    "Ctrl / ⌘ + V anywhere: paste and parse clipboard content (except inside text fields).",
    "Ctrl / ⌘ + F: search within the document.",
    "In the search field, Enter / Shift + Enter jumps to the next / previous match; Esc closes search.",
    "Esc closes the open dialog or menu.",
  ],
  guidePrivacyTitle: "Privacy and safety",
  guidePrivacy: [
    "No account, backend, or analytics scripts. Conversations stay in this browser’s memory and optional local storage.",
    "All pasted content is treated as untrusted: scripts never run, and dangerous links, event attributes, and hostile SVG are stripped.",
    "External images never load by default; click “Load image” explicitly. Offline HTML exports make no external requests.",
  ],
  diagSource: "Source format",
  diagAdapter: "Adapter",
  diagDetection: "Detection reason",
  diagTimings: "Timings",
  diagParseMs: (value: string) => `Parse ${value} ms`,
  diagRenderMs: (value: string) => `Render ${value} ms`,
  diagTotalMs: (value: string) => `Total ${value} ms`,
  diagParseIssues: "Parse and normalization notes",
  diagRenderIssues: "Render notes",
  diagNoIssues: "No repairs or fallbacks were needed.",
  diagStats: "Structure stats",
  diagCopy: "Copy diagnostics JSON",
  diagCopied: "Diagnostics copied",
  diagNotAvailable: "Nothing has been parsed yet.",
  aboutLead: "Paste an answer or a conversation, check the result and export a copy to read offline.",
  aboutVersion: "Version",
  aboutPrivacyTitle: "Offline and privacy",
  aboutPrivacy: [
    "This browser parses the conversation. Choosing “Load image” or opening a link contacts the external site.",
    "Archive HTML has no scripts. Interactive HTML runs the built-in reader offline.",
    "Once cached, the app can open offline. Back up saved conversations before clearing site data.",
  ],
  aboutLanguage: "Interface language",
  aboutLocalData: "Local data",
  aboutLocalDataNote: "“Save to this browser” writes the parsed conversation to IndexedDB, scoped to this browser and site address.",
  aboutDeleteLocal: "Delete all local records",
  aboutDeletedLocal: "Local records deleted",
  aboutRepo: "GitHub repository and feedback",
  aboutLicense: "AGPL-3.0-only",
  aboutOfflineReady: "Basic offline ready",
  aboutOfflinePending: "Offline cache: preparing (available after first online visit)",

  pasteDialogTitle: "Paste manually",
  pasteDialogDescription: "Paste the copied content into the field below, then choose “Load”.",
  pasteDialogLabel: "Pasted content",
  pasteDialogPlaceholder: "Press Ctrl / ⌘ + V here to paste Markdown, plain text, or HTML…",
  pasteDialogLoad: "Load",
  pasteDialogCancel: "Cancel",

  confirmTitle: "Please confirm",
  confirmClear: "Clear the current content?",
  confirmDeleteSession: "Delete this local record?",
  confirmDeleteAll: "Move all local records to Trash?",
  confirmOk: "Confirm",
  confirmCancel: "Cancel",

  sessionsTitle: "Local records",
  sessionsEmpty: "No saved records yet. Use “Save to this browser” in the More menu.",
  sessionsOpen: "Open",
  sessionsDelete: "Delete",
  sessionsDeleteAll: "Delete all",
  sessionsSavedAt: "Saved",
  sessionsMeta: (format: string, count: number, time: string) => `${format} · ${count} ${count === 1 ? "message" : "messages"} · ${time}`,
  sessionsLocalNote: "Records live only in this browser’s IndexedDB and are never synced to a server.",
  sessionsRestoreNote: "Restoring from a local record includes the parsed conversation only; the original clipboard HTML is not kept.",
  sessionsQuota: "Local storage is full. Delete some records first.",

  irTitle: "Parsed result (Conversation IR)",
  irDescription: "This is the normalized conversation intermediate representation without the raw clipboard input. It can be re-imported or processed programmatically.",
  irCopy: "Copy IR JSON",

  toastCopied: "Copied",
  toastCopiedMessage: "Message copied as Markdown",
  toastSaved: "Saved to this browser",
  toastSaveFailed: "Save failed. Check site storage permissions and free space.",
  toastDeleted: "Local record deleted",
  toastAllDeleted: "All local records deleted",
  toastExportedHtml: "Self-contained offline HTML exported",
  toastExportedMarkdown: "Markdown exported",
  toastExportedJson: "Structured JSON exported",
  toastExportFailed: "Export failed",
  toastCopyFailed: "Copy failed. Check clipboard permissions and try again.",
  toastCleared: "Current content cleared",
  toastLoaded: "Loaded and parsed",
  toastClipboardUnavailable: "Clipboard could not be read directly. Paste manually instead",
  toastEmptyPaste: "No parseable text in the clipboard",
  toastPrintHint: "Print dialog opened — choose “Save as PDF”",
  toastPrintLarge: "This document is large; printing or generating the PDF may take a while",
  toastRestoredNoHtml: "Opened the saved conversation. It does not include the original clipboard HTML.",
  toastImageFailed: "Could not load the image. Check the link and your connection, then retry.",
  toastLocalUnavailable: "Local storage is not supported in this browser",
  toastNoMarkdown: "Nothing to copy yet",
  toastPwaReady: "Offline cache ready — you can disconnect now",

  errorPrefix: "Could not parse",
  errorEmpty: "There is nothing to parse. Check the clipboard or your input.",
  errorTooLarge: "The input exceeds this tool’s local processing limit. Paste a smaller section and try again.",
  errorGeneric: "Could not parse this selection. Try pasting plain text or a shorter passage.",
};

export function getUiStrings(locale: Locale): UiStrings {
  return locale === "zh" ? ZH : EN;
}

export function detectLocale(): Locale {
  if (typeof navigator !== "undefined") {
    const stored = safeReadLocalePreference();
    if (stored) return stored;
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const lang of languages) {
      if (typeof lang === "string" && lang.toLowerCase().startsWith("zh")) return "zh";
    }
  }
  return "en";
}

const LOCALE_KEY = import.meta.env.BASE_URL==="/chat-exportable-beta/"?"chat-exportable-beta:locale":"chat-exportable:locale";

function safeReadLocalePreference(): Locale | null {
  try {
    const value = localStorage.getItem(LOCALE_KEY);
    if (value === "zh" || value === "en") return value;
  } catch {
    // storage disabled
  }
  return null;
}

export function saveLocalePreference(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    // storage disabled
  }
}

const DIAGNOSTIC_TEXT: Record<string, { zh: string; en: string }> = {
  "reference-partial": {zh:"部分引用没有可核对的链接。",en:"Some sources have no confirmed link."},
  "component-unknown": {zh:"未识别的组件已保留可见内容。",en:"Visible content was retained from an unknown component."},
  "chart-partial": {zh:"图表数据不完整，保留标签或表格。",en:"Incomplete chart data. Labels or tables were retained."},
  "figure-partial": {zh:"已保留图像来源，未嵌入远程图片。",en:"The image source was retained without embedding remote content."},
  "figure-grouped": {zh:"按重复的图片、标题和短字段推断分组。",en:"Groups inferred from repeated images, headings and short fields."},
  "layout-recovered": {zh:"按容器或方向标记保留结构。",en:"Structure retained from containers or direction markers."},
  "favicon-omitted": {zh:"已省略来源图标。",en:"Source icons were omitted."},
  "snapshot-partial": {zh:"仅保留可核对的控件状态。",en:"Only recorded control state was retained."},
  "interaction-incomplete": {zh:"只保留初始状态，未推断公式。",en:"Initial state only. No formula was inferred."},
  "visual-partial": {zh:"比例信息不完整，保留可见文字。",en:"Bar data was incomplete. Visible text was retained."},
  "svg-ignored": { zh: "已移除不安全的 SVG 内容。", en: "Unsafe SVG content was removed." },
  "unsafe-html-removed": { zh: "已移除不安全的 HTML 元素或属性。", en: "Unsafe HTML elements or attributes were removed." },
  "media-ignored": { zh: "已忽略无法静态呈现的嵌入媒体。", en: "Embedded media that cannot be rendered statically was ignored." },
  "math-annotation-missing": {
    zh: "公式缺少 TeX 源码注解，已回退显示原始文本，未猜测公式源码。",
    en: "A formula had no TeX source annotation; its visible text was kept instead of guessing the source.",
  },
  "image-blocked": { zh: "已阻止不安全的图片地址。", en: "An unsafe image address was blocked." },
  "attachment-link-unavailable": {
    zh: "附件原始文件不可访问，已保留名称并标注不可用。",
    en: "An attachment file is unavailable; its name was kept and marked unavailable.",
  },
  "link-blocked": { zh: "已移除不安全的链接地址。", en: "An unsafe link address was removed." },
  "link-reference-missing": {
    zh: "存在未定义的引用链接，已保留文字。",
    en: "A reference link had no definition; its label was kept.",
  },
  "nesting-limit": { zh: "嵌套层级过深，已截断超出部分。", en: "Nesting was too deep; the excess was flattened." },
  "table-limit": { zh: "表格规模超出上限，已截断超出部分。", en: "A table exceeded the size limit; the excess was truncated." },
  "mermaid-limit": {
    zh: "流程图超出数量或长度上限，已按普通代码块保留源码。",
    en: "A Mermaid diagram exceeded limits and was kept as a plain code block.",
  },
  "highlight-skipped": {
    zh: "代码高亮超出性能预算，已按未着色代码显示。",
    en: "Syntax highlighting exceeded the performance budget; code is shown uncolored.",
  },
  "math-fallback": {
    zh: "公式超出数量或长度上限，已回退显示 LaTeX 源码。",
    en: "Math exceeded limits; LaTeX source is shown instead.",
  },
  "plain-text": { zh: "内容按纯文本处理。", en: "Content was treated as plain text." },
  "preamble-preserved": {
    zh: "角色标记之前的前言内容已按未标注角色保留。",
    en: "Text before the first role marker was preserved as an unlabeled message.",
  },
  "code-language": { zh: "代码块语言未在代码围栏中声明。", en: "A code block language was inferred or missing." },
  "chatgpt-structure": { zh: "已识别 ChatGPT 消息结构。", en: "ChatGPT message structure was recognized." },
  "chatgpt-turns": { zh: "已按对话轮次重建消息。", en: "Messages were rebuilt from conversation turns." },
  "chatgpt-markdown": { zh: "已从消息正文区域提取内容。", en: "Content was extracted from message body regions." },
  "chatgpt-fallback": {
    zh: "未找到 ChatGPT 角色标记，已按未标注角色整体提取。",
    en: "No ChatGPT role markers were found; content was extracted as unlabeled.",
  },
  "markdown-detected": { zh: "检测到 Markdown 结构。", en: "Markdown structure was detected." },
  "json-imported": {
    zh: "已识别 chat-exportable 导出的结构化 JSON，并重新校验与规范化。",
    en: "A chat-exportable conversation JSON export was recognized, re-validated, and normalized.",
  },
  "html-fallback-to-text": {
    zh: "HTML 中没有可用的结构标记，已回退按文本解析。",
    en: "The HTML had no usable structure; it was parsed as text instead.",
  },
  "highlight-init-failed": {
    zh: "代码高亮器加载失败，代码以纯文本显示。",
    en: "The syntax highlighter failed to load; code is shown as plain text.",
  },
  "highlight-failed": {
    zh: "部分代码块高亮失败，已按纯文本显示。",
    en: "Some code could not be highlighted and is shown as plain text.",
  },
  "math-render-failed": {
    zh: "部分公式渲染失败，已保留并显示 LaTeX 源码。",
    en: "Some formulas could not be rendered; their LaTeX source is shown.",
  },
  "mermaid-render-failed": {
    zh: "流程图渲染失败，已保留并显示 Mermaid 源码。",
    en: "A Mermaid diagram could not be rendered; its source is shown.",
  },
};

export function localizeDiagnostic(diagnostic: Diagnostic, locale: Locale): string {
  const mapped = DIAGNOSTIC_TEXT[diagnostic.code]?.[locale];
  if (mapped) return mapped;
  const parts=diagnostic.message.split(" / ");
  if(parts.length===2 && /[\u4E00-\u9FFF]/.test(parts[0])!==/[\u4E00-\u9FFF]/.test(parts[1]))
    return parts.find(v=>/[\u4E00-\u9FFF]/.test(v)===(locale==="zh"))??diagnostic.message;
  return diagnostic.message;
}

export function formatTime(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}
