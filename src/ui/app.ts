import {nodeEntries} from "../core/identity";
import {libraryTools,organize,saveSplit} from "./organize";
import {outputSettings} from "./output";
import {componentGraph} from "../core/graph";
import { removeTracking } from "../core/cleanTracking";
import { recoveryDraft } from "./recoveryDraft";
import { review } from "./review";
import { editComponents } from "./components";
import { identity, restoreIdentity } from "../core/identity";
import type { Patch } from "../core/incremental";
import { corrections } from "./corrections";
import { readingEvidence, analyze, sections, originalEvidence, attachEvidence, capturedInput, captureSHA256 } from "../core/evidence";
import { createDraft, type DraftMode } from "../core/draft";
import { acquire } from "../core/acquisition";
import { importQueue } from "./importQueue";
import { DiagnosticsCollector } from "../core/diagnostics";
import { conversationToPlainText, walkBlocks } from "../core/ir";
import { InputLimitError, LIMITS } from "../core/limits";
import { sanitizeHref } from "../core/sanitize";
import { conversationToJson } from "../core/serialize/toJson";
import { conversationToMarkdown, messageToMarkdown } from "../core/serialize/toMarkdown";
import type {
  Conversation,
  Diagnostic,
  ParseResult,
  ParseTimings,
  RawClipboardInput,
  RenderTimings,
} from "../core/types";
import { grade } from "../core/interaction/runtime";
import { APP_VERSION } from "../export/exportHtml";
import {
  copyToClipboard,
  downloadFile,
} from "../export/files";
import { renderConversationInto } from "../render/renderConversation";
import { getRenderLabels } from "../render/labels";
import {
  detectLocale,
  formatTime,
  getUiStrings,
  localizeDiagnostic,
  saveLocalePreference,
  type Locale,
  type UiStrings,
} from "./i18n";
import { createSearchHighlighter, type SearchHighlighter, type SearchState } from "./search";
import {commit,prepare,migrate,records,editRecords,loadRecord,purge,type RecordInfo} from "./library";
import type {Asset} from "../export/material";

type InfoTab = "guide" | "diagnostics" | "about";
type ViewMode = "rendered" | "edit" | "raw";
type RawTab = "text" | "html";

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

function required(parent: Element, selector: string) {
  const element = parent.querySelector<HTMLElement>(selector);
  if (!element) throw new Error("Missing control " + selector);
  return element;
}

function setText(node: HTMLElement, text: string): void {
  node.textContent = text;
}

export function initApp(): void {
  const dom = {
    skipLink: el<HTMLButtonElement>("skip-link"),
    brandLink: el<HTMLAnchorElement>("brand-link"),
    statusText: el("status-text"),
    btnToc: el<HTMLButtonElement>("btn-toc"),
    btnSearch: el<HTMLButtonElement>("btn-search"),
    btnExport: el<HTMLButtonElement>("btn-export"),
    btnMore: el<HTMLButtonElement>("btn-more"),
    btnInfo: el<HTMLButtonElement>("btn-info"),
    exportMenu: el("export-menu"),
    moreMenu: el("more-menu"),
    sessionsCount: el("sessions-count"),
    emptyView: el("empty-view"),
    btnPaste: el<HTMLButtonElement>("btn-paste"),
    btnEmptyManual: el<HTMLButtonElement>("btn-empty-manual"),
    btnEmptySessions: el<HTMLButtonElement>("btn-empty-sessions"),
    emptyError: el("empty-error"),
    emptyErrorTitle: el("empty-error-title"),
    emptyErrorDetail: el("empty-error-detail"),
    readingView: el("reading-view"),
    docBadge: el("doc-badge"),
    docMeta: el("doc-meta"),
    viewSwitch: el("view-switch"),
    tabRendered: el<HTMLButtonElement>("tab-rendered"),
    tabRaw: el<HTMLButtonElement>("tab-raw"),
    docHead: el("doc-head"),
    docTitle: el<HTMLHeadingElement>("doc-title"),
    docSubmeta: el("doc-submeta"),
    searchBar: el("search-bar"),
    searchInput: el<HTMLInputElement>("search-input"),
    searchCount: el("search-count"),
    searchPrev: el<HTMLButtonElement>("search-prev"),
    searchNext: el<HTMLButtonElement>("search-next"),
    searchClose: el<HTMLButtonElement>("search-close"),
    renderPane: el("render-pane"),
    article: el("doc-article"),
    rawPane: el("raw-pane"),
    rawTabText: el<HTMLButtonElement>("raw-tab-text"),
    rawTabHtml: el<HTMLButtonElement>("raw-tab-html"),
    btnCopyRaw: el<HTMLButtonElement>("btn-copy-raw"),
    rawText: el("raw-text"),
    rawHtml: el("raw-html"),
    sheetFooter: el("sheet-footer"),
    btnReplace: el<HTMLButtonElement>("btn-replace"),
    toast: el("toast"),
    infoDialog: el<HTMLDialogElement>("info-dialog"),
    infoTitle: el("info-dialog-title"),
    infoTabs: el("info-tab-guide").parentElement as HTMLElement,
    guideLead: el("guide-lead"),
    guideSteps: el("guide-steps"),
    guideKeyboardTitle: el("guide-keyboard-title"),
    guideKeyboard: el("guide-keyboard"),
    guidePrivacyTitle: el("guide-privacy-title"),
    guidePrivacy: el("guide-privacy"),
    diagnosticsEmpty: el("diagnostics-empty"),
    diagnosticsContent: el("diagnostics-content"),
    diagGrid: el("diag-grid"),
    diagParseTitle: el("diag-parse-title"),
    diagParseList: el("diag-parse-list"),
    diagRenderTitle: el("diag-render-title"),
    diagRenderList: el("diag-render-list"),
    btnCopyDiagnostics: el<HTMLButtonElement>("btn-copy-diagnostics"),
    aboutLead: el("about-lead"),
    aboutVersionLabel: el("about-version-label"),
    aboutVersionValue: el("about-version-value"),
    aboutLicenseValue: el("about-license-value"),
    aboutLanguageLabel: el("about-language-label"),
    aboutOfflineLabel: el("about-offline-label"),
    aboutOfflineValue: el("about-offline-value"),
    aboutPrivacyTitle: el("about-privacy-title"),
    aboutPrivacy: el("about-privacy"),
    aboutLocalTitle: el("about-local-title"),
    aboutLocalNote: el("about-local-note"),
    btnDeleteAllLocal: el<HTMLButtonElement>("btn-delete-all-local"),
    aboutRepoLink: el<HTMLAnchorElement>("about-repo-link"),
    localeButtons: Array.from(document.querySelectorAll<HTMLButtonElement>("[data-locale]")),
    tocDialog: el<HTMLDialogElement>("toc-dialog"),
    tocTitle: el("toc-dialog-title"),
    tocList: el("toc-list"),
    tocEmpty: el("toc-empty"),
    pasteDialog: el<HTMLDialogElement>("paste-dialog"),
    pasteTitle: el("paste-dialog-title"),
    pasteDescription: el("paste-dialog-description"),
    pasteLabel: el("paste-dialog-label"),
    pasteTextarea: el<HTMLTextAreaElement>("paste-textarea"),
    pasteCancel: el<HTMLButtonElement>("paste-cancel"),
    pasteLoad: el<HTMLButtonElement>("paste-load"),
    sessionsDialog: el<HTMLDialogElement>("sessions-dialog"),
    sessionsTitle: el("sessions-dialog-title"),
    sessionsNote: el("sessions-note"),
    sessionsList: el("sessions-list"),
    sessionsEmpty: el("sessions-empty"),
    sessionsDeleteAll: el<HTMLButtonElement>("sessions-delete-all"),
    irDialog: el<HTMLDialogElement>("ir-dialog"),
    irTitle: el("ir-dialog-title"),
    irDescription: el("ir-description"),
    irPre: el("ir-pre"),
    irCopy: el<HTMLButtonElement>("ir-copy"),
    confirmDialog: el<HTMLDialogElement>("confirm-dialog"),
    confirmTitle: el("confirm-title"),
    confirmMessage: el("confirm-message"),
    confirmOk: el<HTMLButtonElement>("confirm-ok"),
    confirmCancel: el<HTMLButtonElement>("confirm-cancel"),
  };

  let locale: Locale = detectLocale();
  let strings: UiStrings = getUiStrings(locale);
  let conversation: Conversation | null = null;
  const recoveryUndo: {before:Conversation;after:Conversation}[] = [];
  const viewport = window.visualViewport;
  function fitViewport() {
    if (!viewport || viewport.scale !== 1) return;
    document.documentElement.style.setProperty("--visible-height", viewport.height+"px");
  }
  viewport?.addEventListener("resize",fitViewport);
  fitViewport();
  let parseTimings: ParseTimings | null = null;
  let renderTimings: RenderTimings | null = null;
  let renderIssues = new DiagnosticsCollector();
  let currentView: ViewMode = "rendered";
  let rawTab: RawTab = "text";
  let search: SearchHighlighter | null = null;
  let searchOpen = false;
  let searchDebounce: ReturnType<typeof setTimeout> | undefined;
  let renderSeq = 0;
  let rendering: AbortController | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let offlineReady = false;
  let sessions: RecordInfo[] = [];
  let activeRecord:string|undefined;
  let related:string[]=[];
  let trash=false;
  let libraryReady:Promise<void>|undefined;
  let libraryEpoch=0;
  let confirmResolve: ((ok: boolean) => void) | null = null;
  let infoTab: InfoTab = "guide";

  const input = el<HTMLTextAreaElement>("edit-input"),
    mode = el<HTMLSelectElement>("edit-mode");
  let draft: ReturnType<typeof createDraft> | undefined;
  let original: Conversation | null = null;
  let dirty = false,
    pending = false,
    invalid = false,
    readingY = 0;
  let timer: number | undefined;
  let saved: string | undefined;
  let activeMode: DraftMode = "text";
  let composing = false;
  type Change = { value: string; cursor: number; doc?: Conversation };
  let replay: Conversation | undefined;
  let epoch = 0;
  let history: Change[] = [],
    future: Change[] = [];

  // Only the native textarea is paged. The source, revisions, parser,
  // preview and exports always span the entire document.
  let left = "",
    right = "",
    allText = false;
  const pages = el("edit-pages"),
    prev = el<HTMLButtonElement>("edit-prev"),
    nextPage = el<HTMLButtonElement>("edit-next"),
    all = el<HTMLButtonElement>("edit-all");
  function value() {
    return left + input.value + right;
  }
  function long(source: string) {
    return source.length > 100000 || (source.length > 8192 && source.split("\n", 801).length > 800);
  }
  function pageTo(source: string, offset: number, focus = false) {
    const paged = !allText && long(source);
    let start = 0,
      end = source.length;
    if (paged) {
      // Chunks are delimited by blank lines whenever possible. Never split
      // surrogate pairs. A single long line is editable across pages too.
      while (start < source.length) {
        end = Math.min(start + 24000, source.length);
        const lineBreaks = source.slice(start, end).split("\n", 241);
        if (lineBreaks.length === 241) end = start + lineBreaks.slice(0, 240).join("\n").length + 1;
        if (end < source.length) {
          const gap = source.lastIndexOf("\n\n", end - 2);
          if (gap >= start + (end - start) / 2) end = gap + 2;
          if (/[\uD800-\uDBFF]/.test(source[end - 1])) end--;
        }
        if (end > offset || end === source.length) break;
        start = end;
      }
    }
    left = source.slice(0, start);
    right = source.slice(end);
    input.value = source.slice(start, end);
    pages.hidden = !long(source);
    input.setSelectionRange(offset - start, offset - start);
    input.scrollTop = 0;
    if (focus) input.focus({ preventScroll: true });
  }
  function navigate(offset: number) {
    if (!flushDraft()) return;
    closeCorrection();
    pageTo(value(), offset, true);
    last.cursor = offset;
    status();
    const pane = dom.renderPane;
    pane.scrollTop =
      ((pane.scrollHeight - pane.clientHeight) * offset) / Math.max(1, last.value.length);
  }
  prev.onclick = () => navigate(Math.max(0, left.length - 1));
  nextPage.onclick = () => navigate(left.length + input.value.length);
  all.onclick = () => {
    if (!flushDraft()) return;
    allText = !allText;
    navigate(left.length + input.selectionStart);
  };
  let last: Change = { value: "", cursor: 0 };
  const discard = () => (locale === "zh" ? "放弃未保存的工作副本？" : "Discard unsaved changes?");
  const closeCorrection = corrections(
    input,
    el("edit-fields"),
    el<HTMLButtonElement>("edit-revise"),
    () => locale === "zh",
    (text, start, end) => {
      remember();
      input.setRangeText(text, start, end, "end");
      change();
      input.focus();
      flushDraft();
    },
  );
  const structuredPanel = el<HTMLDetailsElement>("component-editor"),
    structuredFields = el("component-fields");
  let structuredId: string | undefined;
  function refreshComponents() {
    structuredPanel.hidden =
      activeMode !== "text" || !conversation || !draft?.converted || pending || invalid;
    if (structuredPanel.hidden || !conversation) return;
    const current = conversation;
    const summary = structuredPanel.querySelector("summary") ?? document.createElement("summary");
    summary.textContent = locale === "zh" ? "编辑组件" : "Edit components";
    structuredPanel.prepend(summary);
    editComponents(
      structuredFields,
      current,
      locale === "zh",
      (next) => {
        if (current !== conversation || pending || invalid || !draft) return;
        structuredId = structuredFields.querySelector("select")?.value;
        const nextDraft = createDraft(next);
        remember();
        draft = nextDraft;
        apply({ value: nextDraft.base.text, cursor: 0, doc: next });
        flushDraft();
        dirty = true;
        status();
        structuredFields.querySelector("select")?.focus();
      },
      structuredId,
    );
    structuredPanel.hidden = structuredFields.hidden;
  }
  const recovery = recoveryDraft(async (result,item)=>{
    if(dirty && !(await askConfirm(discard())))return;
    await setConversation(result);
    switchView("edit");
    mode.value=item.mode;
    showDraft();
    recovery.resume(item.id);
    apply({value:item.value,cursor:item.cursor});
    flushDraft();
  },()=>showToast(strings.toastSaveFailed));
  recovery.enable.onchange=()=>{
    if(recovery.enable.checked && original)recovery.schedule(original,activeMode,last.value,last.cursor);
    else recovery.pause();
  };
  function resetEditor(doc: Conversation | null) {
    recovery.reset();
    structuredId = undefined;
    structuredPanel.open = false;
    structuredPanel.hidden = true;
    structuredFields.replaceChildren();
    structuredPanel.querySelector("summary")?.remove();
    closeCorrection();
    window.clearTimeout(timer);
    original = doc;
    composing = false;
    replay = undefined;
    epoch++;
    draft = undefined;
    pending = dirty = invalid = false;
    readingY = 0;
    saved = undefined;
    activeMode = "text";
    history = [];
    future = [];
    input.value = "";
    left = right = "";
    allText = false;
    pages.hidden = true;
    last = { value: "", cursor: 0 };
    el("edit-before").textContent = "";
    el("edit-before").hidden = true;
    el("edit-compare").setAttribute("aria-expanded", "false");
    el("edit-status").textContent = "";
  }
  function status() {
    const zh = locale === "zh";
    el<HTMLButtonElement>("edit-undo").disabled = !history.length;
    el<HTMLButtonElement>("edit-redo").disabled = !future.length;
    if (!pages.hidden) {
      prev.disabled = !left;
      nextPage.disabled = !right;
      prev.textContent = zh ? "上一段" : "Previous";
      nextPage.textContent = zh ? "下一段" : "Next";
      all.textContent = allText ? (zh ? "分段" : "Paginate") : zh ? "编辑全文" : "Edit all";
      el("edit-range").textContent =
        left.length + 1 + "–" + (left.length + input.value.length) + " / " + last.value.length;
    }
    const conflict = conversation?.diagnostics.some((d) => d.code === "edit-conflict");
    const hint = invalid
      ? zh
        ? "解析失败，已暂停导出"
        : "Parse failed. Export paused"
      : pending
        ? zh
          ? "更新中…"
          : "Updating…"
        : conflict
          ? zh
            ? "请核对引用、消息或交互映射"
            : "Check citations, messages or interactions"
          : draft?.protectedBlocks.size && activeMode === "text"
            ? zh
              ? "保留区块编号，内容可修订"
              : "Keep block IDs when editing"
            : activeMode === "html"
              ? zh
                ? "高级源码 · 仅安全解析"
                : "Advanced source · Safe parsing only"
              : zh
                ? "在阅读页预览"
                : "Preview in Read";
    el("edit-status").textContent = (dirty ? (zh ? "未保存 · " : "Unsaved · ") : "") + hint;
    el("edit-status").classList.toggle("warning", !!conflict || invalid);
  }
  function showDraft() {
    if (!draft) return;
    history = [];
    future = [];
    activeMode = mode.value as DraftMode;
    closeCorrection();
    el("edit-revise").hidden = activeMode === "html";
    allText = false;
    pageTo(draft.base[activeMode], 0);
    last = { value: value(), cursor: 0, doc: original ?? undefined };
    refreshComponents();
    el("edit-before").textContent = last.value;
    status();
  }
  function flushDraft() {
    if (composing) return false;
    if (!pending || !draft || !original || !conversation) return !invalid;
    window.clearTimeout(timer);
    pending = false;
    invalid = false;
    try {
      const layout = el<HTMLInputElement>("recover-layout").checked;
      let patch: Patch | undefined;
      const token = ++epoch;
      const restore =
        replay ??
        (last.value === draft.base[activeMode] && layout && !structuredId ? original : undefined);
      replay = undefined;
      if (restore) {
        const restored = structuredClone(restore);
        const prior = identity(conversation),
          data = identity(restore);
        restoreIdentity(restored, {
          ...data,
          revision: prior.revision + 1,
          next: Math.max(data.next, prior.next),
        });
        attachEvidence(restored, originalEvidence(original));
        conversation = restored;
        if (draft.converted && activeMode === "text" && structuredId) draft = createDraft(restored);
      } else {
        const result = draft.parse(activeMode, last.value, conversation, layout);
        parseTimings = result.timings;
        if (!dom.article.hasAttribute("aria-busy")) patch = result.patch;
        conversation = result.conversation;
      }
      last.doc = conversation;
      refreshComponents();
      dom.article.dataset.ceUpdate = patch ? "local" : "full";
      const previewY = dom.renderPane.scrollTop;
      updateDocumentMeta();
      void renderCurrent(patch).then(() => {
        if (epoch === token && currentView === "edit") dom.renderPane.scrollTop = previewY;
      });
    } catch (error) {
      invalid = true;
      showToast(error instanceof InputLimitError ? limitErrorMessage(error) : strings.errorGeneric);
    }
    status();
    return !invalid;
  }
  function change() {
    if (!draft) return;
    last = { value: value(), cursor: left.length + input.selectionStart };
    if(original) recovery.schedule(original,activeMode,last.value,last.cursor);
    const base = draft.base[activeMode];
    dirty = last.value !== (saved ?? (structuredId ? undefined : base));
    pending = true;
    structuredPanel.hidden = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(flushDraft, 24);
    status();
  }
  function remember() {
    history.push(last);
    const max = Math.min(80, Math.max(1, Math.floor(4000000 / Math.max(1, last.value.length))));
    if (history.length > max) history.splice(0, history.length - max);
    let budget = 4000000;
    for (let i = history.length - 1; i >= 0; i--) {
      budget -= history[i].value.length;
      if (budget < 0) {
        history.splice(0, i + 1);
        break;
      }
    }
    future = [];
  }
  input.addEventListener("beforeinput", () => {
    last.cursor = left.length + input.selectionStart;
  });
  input.addEventListener("compositionstart", () => {
    composing = true;
    window.clearTimeout(timer);
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    if (value() !== last.value) remember();
    replay = undefined;
    change();
  });
  input.addEventListener("input", (event) => {
    if (composing || (event instanceof InputEvent && event.isComposing)) return;
    replay = undefined;
    if (value() !== last.value) {
      remember();
      change();
    }
  });
  function apply(item: Change) {
    closeCorrection();
    pageTo(item.value, item.cursor);
    replay = item.doc;
    input.focus({ preventScroll: true });

    change();
  }
  function undo(redo = false) {
    const item = (redo ? future : history).pop();
    if (!item) return;
    (redo ? history : future).push(last);
    apply(item);
  }
  input.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.isComposing) return;
    const k = e.key.toLowerCase();
    if (k === "z" || k === "y") {
      e.preventDefault();
      undo(k === "y" || e.shiftKey);
    }
  });
  el("edit-undo").onclick = () => undo();
  el("edit-redo").onclick = () => undo(true);
  el("edit-reset").onclick = () => {
    if (!draft) return;
    remember();
    if (structuredId && original) {
      structuredId = undefined;
      draft = createDraft(original);
    }
    apply({ value: draft.base[activeMode], cursor: 0 });
    flushDraft();
  };
  el("edit-compare").onclick = () => {
    const before = el("edit-before");
    before.hidden = !before.hidden;
    el("edit-compare").setAttribute("aria-expanded", String(!before.hidden));
  };
  mode.onchange = async () => {
    if (dirty && !(await askConfirm(discard()))) {
      mode.value = activeMode;
      return;
    }
    saved = undefined;
    showDraft();
    change();
    flushDraft();
  };
  window.addEventListener("beforeunload", (event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  // ---------- Toast ----------

  function showToast(message: string): void {
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, 3600);
  }

  // ---------- Error helpers ----------

  function limitErrorMessage(error: InputLimitError): string {
    switch (error.code) {
      case "empty-input":
      case "empty-content":
        return strings.errorEmpty;
      case "input-too-large":
      case "too-many-messages":
      case "too-many-blocks":
        return strings.errorTooLarge;
      default:
        return strings.errorGeneric;
    }
  }

  function showEmptyError(message: string): void {
    setText(dom.emptyErrorTitle, strings.emptyErrorTitle);
    setText(dom.emptyErrorDetail, message);
    dom.emptyError.hidden = false;
  }

  function clearEmptyError(): void {
    dom.emptyError.hidden = true;
    setText(dom.emptyErrorDetail, "");
  }

  // ---------- Localized static UI ----------

  function updateStaticTexts(): void {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    for(const node of document.querySelectorAll<HTMLElement>("[data-zh][data-en]")){
      node.textContent=node.dataset[locale]??"";
    }
    setText(dom.skipLink, strings.skipLink);
    setText(dom.statusText, offlineReady ? strings.statusOfflineReady : strings.statusLocal);
    dom.btnInfo.setAttribute("aria-label", strings.infoButton);
    dom.btnInfo.title = strings.infoButton;
    dom.brandLink.setAttribute("aria-label", strings.brandHome);
    dom.skipLink.textContent = strings.skipLink;
    dom.btnToc.textContent = strings.toc;
    dom.tocList.setAttribute("aria-label", strings.toc);
    required(dom.exportMenu, '[data-export="interactive"]').textContent =
      locale === "zh" ? "交互 HTML" : "Interactive HTML";
    dom.btnSearch.textContent = strings.search;
    dom.btnExport.textContent = strings.export;
    dom.btnMore.setAttribute("aria-label", strings.more);
    dom.exportMenu.setAttribute("aria-label", strings.export);
    dom.moreMenu.setAttribute("aria-label", strings.more);
    const zh = locale === "zh";
    const shortcut = /Mac/i.test(navigator.platform) ? "Command + V" : "Ctrl + V";
    setText(
      dom.btnPaste,
      matchMedia("(pointer: coarse), (max-width: 600px)").matches
        ? zh
          ? "粘贴"
          : "Paste"
        : shortcut,
    );
    dom.btnPaste.setAttribute("aria-label", strings.pasteButton + " · " + dom.btnPaste.textContent);
    setText(el("btn-file"), zh ? "打开本地文件" : "Open local file");
    setText(el("inspect-label"), zh ? "剪贴板检查器" : "Clipboard inspector");
    setText(el("inspect-format"), zh ? "格式" : "Format");
    setText(el("inspect-save"), zh ? "导出原始样本" : "Save raw sample");
    setText(el("inspect-redact"), zh ? "生成脱敏夹具" : "Create redacted fixture");
    setText(el("offline-all"), zh ? "下载完整离线资源" : "Download all offline resources");
    setText(
      el("layout-label"),
      zh
        ? "自动组合语义块（切换后重新解析当前原文）"
        : "Group semantic blocks (reparse current source)",
    );
    setText(
      el("clean-label"),
      zh
        ? "导入时移除 utm_source、utm_campaign、utm_medium"
        : "Remove utm_source, utm_campaign, utm_medium on import",
    );
    setText(dom.btnEmptyManual, strings.emptyManual);
    setText(dom.btnEmptySessions, strings.emptySessions);
    setText(dom.tabRendered, strings.tabRendered);
    setText(dom.tabRaw, strings.tabRaw);
    setText(el("edit-revise"), zh ? "修订" : "Revise");
    setText(el("tab-edit"), zh ? "编辑" : "Edit");
    for (const [id, cn, en] of [
      ["undo", "撤销", "Undo"],
      ["redo", "重做", "Redo"],
      ["reset", "还原", "Restore"],
      ["compare", "对照", "Compare"],
    ])
      setText(el("edit-" + id), zh ? cn : en);
    el("edit-input").setAttribute("aria-label", zh ? "工作副本" : "Working copy");
    if (draft) status();
    el("edit-mode").setAttribute("aria-label", zh ? "编辑格式" : "Editing format");
    dom.viewSwitch.setAttribute("aria-label", strings.viewLabel);
    setText(dom.rawTabText, strings.rawPlain);
    setText(dom.rawTabHtml, strings.rawHtml);
    setText(dom.btnCopyRaw, strings.copyRaw);
    dom.searchInput.placeholder = strings.searchPlaceholder;
    dom.searchInput.setAttribute("aria-label", strings.searchPlaceholder);
    dom.searchPrev.setAttribute("aria-label", strings.searchPrev);
    dom.searchPrev.title = `${strings.searchPrev} (Shift+Enter)`;
    dom.searchNext.setAttribute("aria-label", strings.searchNext);
    dom.searchNext.title = `${strings.searchNext} (Enter)`;
    dom.searchClose.setAttribute("aria-label", strings.searchClose);
    dom.searchClose.title = `${strings.searchClose} (Esc)`;
    for (const node of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
      const key = node.dataset.i18n as keyof UiStrings | undefined;
      if (key && typeof strings[key] === "string") setText(node, strings[key] as string);
    }
    setText(dom.tocTitle, strings.tocTitle);
    setText(dom.tocEmpty, strings.tocEmpty);
    setText(dom.pasteTitle, strings.pasteDialogTitle);
    setText(dom.pasteDescription, strings.pasteDialogDescription);
    setText(dom.pasteLabel, strings.pasteDialogLabel);
    dom.pasteTextarea.placeholder = strings.pasteDialogPlaceholder;
    setText(dom.pasteCancel, strings.pasteDialogCancel);
    setText(dom.pasteLoad, strings.pasteDialogLoad);
    setText(el("draft-label"),locale==="zh"?"本地保留草稿和原文":"Keep draft and original locally");
    setText(dom.sessionsTitle, strings.sessionsTitle);
    setText(dom.sessionsNote, strings.sessionsLocalNote + " " + strings.sessionsRestoreNote);
    setText(dom.sessionsEmpty, strings.sessionsEmpty);
    setText(dom.sessionsDeleteAll, strings.sessionsDeleteAll);
    setText(dom.irTitle, strings.irTitle);
    setText(dom.irDescription, strings.irDescription);
    setText(dom.irCopy, strings.irCopy);
    setText(dom.confirmTitle, strings.confirmTitle);
    setText(dom.confirmOk, strings.confirmOk);
    setText(dom.confirmCancel, strings.confirmCancel);
    for (const button of document.querySelectorAll<HTMLElement>("[data-close-dialog]")) {
      if (button.getAttribute("aria-label") || button.classList.contains("dialog-close")) {
        button.setAttribute("aria-label", strings.dialogClose);
      }
    }
    // Info dialog static content
    setText(dom.infoTitle, strings.infoTitle);
    const tabs: Array<[string, InfoTab, string]> = [
      ["info-tab-guide", "guide", strings.infoTabGuide],
      ["info-tab-diagnostics", "diagnostics", strings.infoTabDiagnostics],
      ["info-tab-about", "about", strings.infoTabAbout],
    ];
    for (const [id, , label] of tabs) setText(el(id), label);
    setText(dom.guideLead, strings.guideLead);
    renderList(dom.guideSteps, strings.guideSteps, "li");
    setText(dom.guideKeyboardTitle, strings.guideKeyboardTitle);
    renderList(dom.guideKeyboard, strings.guideKeyboard, "li");
    setText(dom.guidePrivacyTitle, strings.guidePrivacyTitle);
    renderList(dom.guidePrivacy, strings.guidePrivacy, "li");
    setText(dom.diagnosticsEmpty, strings.diagNotAvailable);
    setText(el("trial-label"),locale==="zh"?"下次导入时试算乘积假设（仅初值吻合，原函数未知）":"Try product hypotheses on next import (initial values only, original function unknown)");
    setText(el("auto-label"),locale==="zh"?"自动重建异常段落（下次导入）":"Auto-reconstruct damaged paragraphs on import");
    setText(dom.diagParseTitle, strings.diagParseIssues);
    setText(dom.diagRenderTitle, strings.diagRenderIssues);
    setText(dom.btnCopyDiagnostics, strings.diagCopy);
    setText(dom.aboutLead, strings.aboutLead);
    setText(dom.aboutVersionLabel, strings.aboutVersion);
    setText(dom.aboutVersionValue, APP_VERSION);
    setText(dom.aboutLicenseValue, strings.aboutLicense);
    setText(dom.aboutLanguageLabel, strings.aboutLanguage);
    setText(dom.aboutOfflineLabel, locale === "zh" ? "离线" : "Offline");
    setText(
      dom.aboutOfflineValue,
      offlineReady ? strings.aboutOfflineReady : strings.aboutOfflinePending,
    );
    setText(dom.aboutPrivacyTitle, strings.aboutPrivacyTitle);
    renderList(dom.aboutPrivacy, strings.aboutPrivacy, "li");
    setText(dom.aboutLocalTitle, strings.aboutLocalData);
    setText(dom.aboutLocalNote, strings.aboutLocalDataNote);
    setText(dom.btnDeleteAllLocal, strings.aboutDeleteLocal);
    setText(dom.aboutRepoLink, strings.aboutRepo);
    for (const button of dom.localeButtons) {
      button.classList.toggle("is-active", button.dataset.locale === locale);
      button.setAttribute("aria-pressed", String(button.dataset.locale === locale));
    }
    document.title = conversation?.title?.trim()
      ? `${conversation.title.trim()} · chat-exportable`
      : "chat-exportable";
    if (!conversation) showEmptyViewState();
    updateSearchCount(search?.state() ?? { query: "", total: 0, current: -1, truncated: false });
  }

  function renderList(container: HTMLElement, items: readonly string[], tag: "li"): void {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const node = document.createElement(tag);
      node.textContent = item;
      fragment.appendChild(node);
    }
    container.replaceChildren(fragment);
  }

  function setLocale(next: Locale): void {
    if (next === locale) return;
    locale = next;
    saveLocalePreference(locale);
    strings = getUiStrings(locale);
    updateStaticTexts();
    updateDocumentMeta();
    updateRawPane();
    renderDiagnostics();
    refreshTocText();
    if (sessionsDialogIsOpen()) renderSessionsDialog();
    updateSessionsCount();
    void rehydrateRendered();
  }

  async function rehydrateRendered(): Promise<void> {
    if (!conversation) return;
    closeSearch();
    await renderCurrent();
  }

  // ---------- Views ----------

  function showEmptyViewState(): void {
    dom.emptyView.hidden = false;
    dom.readingView.hidden = true;
    dom.btnToc.hidden = true;
    dom.btnSearch.hidden = true;
    dom.btnExport.hidden = true;
    dom.btnMore.hidden = true;
    document.title = "chat-exportable";
  }

  function showReadingChrome(): void {
    dom.emptyView.hidden = true;
    dom.readingView.hidden = false;
    dom.btnSearch.hidden = false;
    dom.btnExport.hidden = false;
    dom.btnMore.hidden = false;
  }

  function updateReadingActions(): void {
    const headingCount = conversation?.stats.headingCount ?? 0;
    dom.btnToc.hidden = !conversation || headingCount === 0 || !headings.length;
    dom.btnSearch.hidden = !conversation;
    dom.btnExport.hidden = !conversation;
    dom.btnMore.hidden = !conversation;
  }

  function formatName(format: string): string {
    return strings.formatNames[format] ?? format;
  }

  function updateDocumentMeta(): void {
    if (!conversation) return;
    const conv = conversation;
    const title = conv.title.trim() || strings.untitled;
    setText(dom.docTitle, title);
    dom.docTitle.title = title;
    dom.docTitle.hidden = true;
    setText(dom.docBadge, formatName(conv.source.format));
    const parseMs = parseTimings ? parseTimings.totalMs.toFixed(2) : "0";
    dom.docMeta.hidden = true;
    setText(dom.docMeta, `${strings.metaSource} ${conv.source.adapter} · ${parseMs} ms`);
    const subParts = [
      strings.metaMessages(conv.messages.length),
      strings.metaChars(conv.stats.charCount),
      strings.metaWords(conv.stats.wordCount),
    ];
    if (conv.stats.codeBlockCount) {
      subParts.push(
        locale === "zh"
          ? `${conv.stats.codeBlockCount} 代码块`
          : `${conv.stats.codeBlockCount} code`,
      );
    }
    if (conv.stats.mathCount) {
      subParts.push(
        locale === "zh" ? `${conv.stats.mathCount} 公式` : `${conv.stats.mathCount} math`,
      );
    }
    if (conv.stats.mermaidCount) {
      subParts.push(
        locale === "zh" ? `${conv.stats.mermaidCount} 图表` : `${conv.stats.mermaidCount} diagrams`,
      );
    }
    if (conv.stats.imageCount) {
      subParts.push(
        locale === "zh" ? `${conv.stats.imageCount} 图片` : `${conv.stats.imageCount} images`,
      );
    }
    setText(dom.docSubmeta, subParts.join(" · "));
    document.title = `${title} · chat-exportable`;
  }

  function updateRawPane(): void {
    if (!conversation) return;
    const source = original ?? conversation;
    const raw = capturedInput(source) ?? source.source.raw;
    const digest = el("raw-digest");
    digest.textContent = "";
    if (currentView === "raw") {
      void captureSHA256(source).then(value=>{
        if ((original ?? conversation) !== source) return;
        digest.textContent = value ? "SHA-256 · "+value : (locale==="zh"?"本地记录缺少原始档案":"Original capture unavailable in local record");
      }).catch(()=>{
        if ((original ?? conversation) === source) digest.textContent = locale==="zh"?"无法校验 SHA-256":"SHA-256 unavailable";
      });
    }
    setText(dom.rawText, raw.text.trim() ? raw.text : strings.rawTextEmpty);
    setText(dom.rawHtml, raw.html.trim() ? raw.html : strings.rawHtmlEmpty);
    applyRawTab(rawTab);
    setRawTabEnabled("html", raw.html.trim().length > 0);
  }

  function setRawTabEnabled(tab: RawTab, enabled: boolean): void {
    const button = tab === "html" ? dom.rawTabHtml : dom.rawTabText;
    button.disabled = !enabled;
    button.setAttribute("aria-disabled", String(!enabled));
    if (!enabled && rawTab === tab) {
      rawTab = "text";
      applyRawTab(rawTab);
    }
  }

  function applyRawTab(tab: RawTab): void {
    rawTab = tab;
    const isText = tab === "text";
    dom.rawTabText.classList.toggle("is-active", isText);
    dom.rawTabHtml.classList.toggle("is-active", !isText);
    dom.rawTabText.setAttribute("aria-selected", String(isText));
    dom.rawTabHtml.setAttribute("aria-selected", String(!isText));
    dom.rawTabText.tabIndex = isText ? 0 : -1;
    dom.rawTabHtml.tabIndex = isText ? -1 : 0;
    dom.rawText.hidden = !isText;
    dom.rawHtml.hidden = isText;
  }

  function switchView(view: ViewMode): void {
    if (!conversation) return;
    if(view==="edit")showEntireDocument();
    if (view !== "rendered") closeSearch();
    if (currentView === "rendered" && view !== "rendered") readingY = window.scrollY;
    if (view !== "edit" && !flushDraft() && view === "rendered") return;
    if (view === "edit" && !draft && original) {
      draft = createDraft(original);
      mode.options[1].disabled = !draft.raw.html;
      mode.value = "text";
      showDraft();
    }
    const leaving = currentView !== "rendered" && view === "rendered";
    currentView = view;
    const rendered = view === "rendered";
    const editing = view === "edit";
    dom.readingView.classList.toggle("editing", editing);
    el("edit-pane").hidden = !editing;
    dom.renderPane.hidden = view === "raw";
    dom.rawPane.hidden = view !== "raw";
    el("tab-edit").classList.toggle("is-active", editing);
    el("tab-edit").setAttribute("aria-selected", String(editing));
    el("tab-edit").tabIndex = editing ? 0 : -1;
    dom.tabRendered.classList.toggle("is-active", rendered);
    dom.tabRaw.classList.toggle("is-active", view === "raw");
    dom.tabRendered.setAttribute("aria-selected", String(rendered));
    dom.tabRaw.setAttribute("aria-selected", String(view === "raw"));
    dom.tabRendered.tabIndex = rendered ? 0 : -1;
    dom.tabRaw.tabIndex = view === "raw" ? 0 : -1;
    dom.docHead.hidden = false;
    if (rendered) refreshTocText();
    if (view === "raw") updateRawPane();
    if (leaving) requestAnimationFrame(() => window.scrollTo(0, readingY));
    if (editing || view === "raw") window.scrollTo(0, 0);
    if (editing) status();
    syncSidebar();
  }

  // ---------- Parsing & rendering ----------

  let formats = new Map<string, string>();
  let inspectionError = "";
  function inspectUnsupported(types: Map<string, string>) {
    formats = types;
    inspectionError = strings.toastEmptyPaste;
    showToast(inspectionError);
  }
  function refreshInspector() {
    const select = el<HTMLSelectElement>("inspect-mime");
    select.replaceChildren(...Array.from(formats.keys(), (key) => new Option(key, key)));
    el("inspect-raw").textContent = formats.get(select.value) ?? "";
    const paths: string[] = [];
    for (const m of conversation?.messages ?? [])
      walkBlocks(m.blocks, (b) => {
        if (b.type === "semantic")
          paths.push(
            [
              m.id,
              b.source,
              b.rule,
              b.kind,
              b.level,
              b.missing,
              b.interaction && grade(b.interaction),
              b.interaction?.loss,
              b.interaction?.evidence,
            ]
              .filter(Boolean)
              .join(" · "),
          );
        else if (["mermaid", "math", "table"].includes(b.type)) paths.push(m.id + " · " + b.type);
      });
    if (original && conversation) {
      const index = originalEvidence(original);
      paths.push(
        JSON.stringify(
          {
            original: index.nodes,
            identity: identity(conversation),
            truncated: index.truncated,
            working: analyze(conversation, index),
            graph:componentGraph(conversation),
          },
          null,
          2,
        ),
      );
    }
    el("inspect-summary").textContent =
      inspectionError || [conversation?.source.adapter, ...paths].join("\n");
    el<HTMLButtonElement>("inspect-save").disabled = !formats.size;
    el<HTMLButtonElement>("inspect-redact").disabled = !formats.size || !!inspectionError;
  }
  el("inspect-mime").addEventListener("change", () => {
    el("inspect-raw").textContent = formats.get(el<HTMLSelectElement>("inspect-mime").value) ?? "";
  });
  for (const redacted of [false, true]) {
    el(redacted ? "inspect-redact" : "inspect-save").addEventListener("click", async () => {
      const message = redacted
        ? locale === "zh"
          ? "只导出合成的结构夹具？"
          : "Save synthetic structure only?"
        : locale === "zh"
          ? "原始样本可能包含对话、令牌和个人信息。确认仅保存到本机？"
          : "Raw data may include secrets and private conversations. Save locally?";
      if (!(await askConfirm(message))) return;
      // Never include arbitrary MIME names, attributes, links, code or user strings in fixtures.
      const fixture = {
        provenance: "synthetic",
        capturedAt: null,
        html: conversation?.messages
          .map(
            (m) =>
              "<section>" +
              m.blocks
                .map((b) =>
                  b.type === "heading"
                    ? "<h2>Heading</h2>"
                    : b.type === "table"
                      ? "<table><tr><td>Cell</td></tr></table>"
                      : b.type === "code"
                        ? "<pre>Code</pre>"
                        : "<p>Text</p>",
                )
                .join("") +
              "</section>",
          )
          .join(""),
      };
      downloadFile({
        filename: redacted ? "fixture.json" : "private-sample.json",
        mime: "application/json",
        content: JSON.stringify(redacted ? fixture : Object.fromEntries(formats), null, 2),
      });
    });
  }
  el("recover-layout").addEventListener("change", () => {
    if (draft) {
      pending = true;
      flushDraft();
      return;
    }
    const raw = conversation?.source.raw;
    if (raw && (raw.html || raw.text)) void handleInput(raw, formats);
  });
  const parseSettings=()=>({
    recoverLayout:el<HTMLInputElement>("recover-layout").checked,
    productTrial:el<HTMLInputElement>("product-trial").checked,
    reconstruction:el<HTMLInputElement>("auto-recovery").checked?{}:false as const,
  });
  const sourceSettings=importQueue(el("import-queue"),parseSettings,async (result,files)=>{
    if(dirty && !(await askConfirm(discard())))return false;
    formats.clear();
    if(el<HTMLInputElement>("clean-tracking").checked)removeTracking(result.conversation);
    await setConversation(result,files);
    return true;
  },async (result,files)=>{
    if(el<HTMLInputElement>("clean-tracking").checked)removeTracking(result.conversation);
    try{
      await commit([await prepare(result.conversation,files)]);
      await updateSessionsCount();return true;
    }catch(e){showToast(strings.toastSaveFailed+" · "+(e as Error).message);return false}
  },showToast);
  async function handleInput(
    raw: RawClipboardInput,
    types = new Map<string, string>(),
  ): Promise<boolean> {
    if (dirty && !(await askConfirm(discard()))) return false;
    formats = types;
    inspectionError = "";
    if (raw.html && raw.html.length <= LIMITS.maxHtmlChars) formats.set("text/html", raw.html);
    if (raw.text && raw.text.length <= LIMITS.maxTextChars) formats.set("text/plain", raw.text);
    el("inspect-raw").textContent = "";
    el("inspect-summary").textContent = "";
    dom.irPre.textContent = "";
    if (!raw.html.trim() && !raw.text.trim()) {
      showToast(strings.toastEmptyPaste);
      if (!conversation) showEmptyError(strings.errorEmpty);
      return false;
    }
    let result: ParseResult;
    try {
      const settings=sourceSettings();
      if(settings.kind==="html"&&!raw.html)raw={html:raw.text,text:""};
      result = acquire(raw,{...parseSettings(),...settings});
      if (el<HTMLInputElement>("clean-tracking").checked) {
        removeTracking(result.conversation);
      }
    } catch (error) {
      const message =
        error instanceof InputLimitError ? limitErrorMessage(error) : strings.errorGeneric;
      inspectionError = message;
      if (conversation) showToast(message);
      else showEmptyError(message);
      return false;
    }
    clearEmptyError();
    el<HTMLInputElement>("product-trial").checked=false;
    await setConversation(result);
    return true;
  }

  // Only text-only threads are paged. Full rendering here contains no asynchronous
  // highlighter or diagram work and commits synchronously for native print/select.
  const pageSize=100, readingPages=el("reading-pages");
  let pageStart:number|null=null;
  function showEntireDocument(){
    if(pageStart===null)return;
    pageStart=null;
    void renderCurrent(undefined,true);
  }
  window.addEventListener("beforeprint",showEntireDocument);
  el("read-all").onclick=showEntireDocument;
  function pageBy(delta:number){
    if(pageStart===null||!conversation)return;
    const next=pageStart+pageSize*delta;
    if(next<0||next>=conversation.messages.length)return;
    pageStart=next;
    void renderCurrent();
    window.scrollTo(0,0);
  }
  el("read-next").onclick=()=>pageBy(1);
  el("read-prev").onclick=()=>pageBy(-1);
  async function setConversation(result: ParseResult,files:Asset[]=[],recordId?:string): Promise<void> {
    activeRecord=recordId;related=[];
    const messages=result.conversation.messages;
    pageStart=messages.length>600 && messages.every(m=>m.blocks.every(b=>b.type==="paragraph"&&b.children.every(n=>n.type==="text"||n.type==="break")))?0:null;
    output.reset(files);
    recoveryUndo.length=0;
    resetEditor(result.conversation);
    conversation = result.conversation;
    parseTimings = result.timings;
    renderTimings = null;
    renderIssues = new DiagnosticsCollector();
    currentView = "rendered";
    rawTab = "text";
    closeMenus();
    closeAllDialogsExcept(null);
    showReadingChrome();
    switchView("rendered");
    updateReadingActions();
    updateDocumentMeta();
    updateRawPane();
    updateSessionsCount();
    renderDiagnostics();
    window.scrollTo({ top: 0, behavior: "auto" });
    await renderCurrent();
    dom.tabRendered.focus({ preventScroll: true });
  }

  async function renderCurrent(patch?: Patch,synchronous=false): Promise<void> {
    if (!conversation) return;
    const conv = conversation;
    renderSeq += 1;
    const seq = renderSeq;
    rendering?.abort();
    rendering = new AbortController();
    destroySearch();
    dom.article.setAttribute("aria-busy", "true");
    dom.article.setAttribute("lang", locale === "zh" ? "zh-CN" : "en");
    let result: Awaited<ReturnType<typeof renderConversationInto>>;
    try {
      const start=pageStart??0;
      readingPages.hidden=pageStart===null;
      el<HTMLButtonElement>("read-prev").disabled=start===0;
      el<HTMLButtonElement>("read-next").disabled=start+pageSize>=conv.messages.length;
      el("read-range").textContent=(start+1)+"–"+Math.min(start+pageSize,conv.messages.length)+" / "+conv.messages.length;
      const displayed=pageStart===null?conv:{...conv,messages:conv.messages.slice(start,start+pageSize)};
      result = await renderConversationInto(dom.article, displayed, {
        messageOffset:start,
        mode: "app",
        signal: rendering.signal,
        // Editor previews must commit atomically so the cursor stays in sync.
        progressive: !synchronous && currentView !== "edit",
        patch,
        locale,
      });
    } catch (error) {
      if (seq !== renderSeq) return;
      dom.article.removeAttribute("aria-busy");
      showToast(`${strings.errorPrefix}: ${(error as Error).message}`);
      return;
    }
    if (seq !== renderSeq) return;
    renderTimings = result.timings;
    renderIssues = result.issues;
    for (const issue of renderIssues.list()) {
      if (!conv.diagnostics.some((d) => d.code === issue.code)) conv.diagnostics.push(issue);
    }
    dom.article.removeAttribute("aria-busy");
    populateToc();
    updateReadingActions();
    updateDocumentMeta();
    renderDiagnostics();
    dom.article.dataset.ceRenderMs = String(result.timings.renderMs);
    dom.article.dataset.ceParseMs = String(parseTimings?.totalMs ?? 0);
  }

  function clearConversation(): void {
    activeRecord=undefined;
    pageStart=null;
    output.reset();
    recoveryUndo.length=0;
    el("adaptive-review").replaceChildren();
    renderSeq += 1;
    closeSearch();
    rendering?.abort();
    resetEditor(null);
    conversation = null;
    formats.clear();
    inspectionError = "";
    refreshInspector();
    dom.irPre.textContent = "";
    parseTimings = null;
    renderTimings = null;
    renderIssues = new DiagnosticsCollector();
    dom.article.replaceChildren();
    dom.rawText.textContent = "";
    dom.rawHtml.textContent = "";
    el("raw-digest").textContent = "";
    dom.tocList.replaceChildren();
    sidebar.hidden = true;
    headings = [];
    dom.docTitle.textContent = "";
    closeMenus();
    showEmptyViewState();
    window.scrollTo({ top: 0, behavior: "auto" });
    renderDiagnostics();
    dom.btnPaste.focus({ preventScroll: true });
    showToast(strings.toastCleared);
  }

  function destroySearch(): void {
    search = null;
    searchOpen = false;
    dom.searchBar.hidden = true;
    dom.searchInput.value = "";
    setText(dom.searchCount, "");
  }

  // ---------- TOC ----------

  let tocSource = new Map<string, string>();

  const sidebar = el("toc-sidebar"),
    card = required(dom.tocDialog, ".dialog-card");
  const wide = matchMedia("(min-width: 1000px)");
  let collapsed = false,
    headings: HTMLElement[] = [],
    active: Element | null = null;
  function trackSection() {
    if ((sidebar.hidden && !dom.tocDialog.open) || !headings.length || currentView !== "rendered") return;
    let lo = 0,
      hi = headings.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (headings[mid].getBoundingClientRect().top <= 120) lo = mid + 1;
      else hi = mid;
    }
    let at = Math.max(0,lo-1);
    while(at>0 && dom.tocList.children[at]?.hasAttribute("hidden")) at--;
    const link = dom.tocList.children[at]?.querySelector(".toc-link");
    if (!link || active === link) return;
    active?.removeAttribute("aria-current");
    active = link;
    link.setAttribute("aria-current", "location");
    const area = dom.tocList.parentElement ?? sidebar,
      view = area.getBoundingClientRect(),
      pos = link.getBoundingClientRect();
    if (pos.top < view.top || pos.bottom > view.bottom)
      area.scrollTop += pos.top - view.top - view.height / 3;
  }
  function syncSidebar() {
    if (wide.matches && dom.tocDialog.open) dom.tocDialog.close();
    const parent = wide.matches ? sidebar : dom.tocDialog;
    if (card.parentElement !== parent) parent.append(card);
    sidebar.hidden =
      !wide.matches || collapsed || !conversation || !headings.length || currentView !== "rendered";
    dom.btnToc.setAttribute("aria-controls", parent.id);
    dom.btnToc.setAttribute("aria-expanded", String(!sidebar.hidden || dom.tocDialog.open));
    dom.readingView.classList.toggle("with-sidebar", !sidebar.hidden);
    if (!sidebar.hidden) requestAnimationFrame(trackSection);
  }
  wide.addEventListener("change", syncSidebar);
  window.addEventListener("scroll", trackSection, { passive: true });
  let progressTimer=0;
  window.addEventListener("scroll",()=>{
    const id=activeRecord;
    if(!id||currentView!=="rendered"||dom.article.hasAttribute("aria-busy"))return;
    clearTimeout(progressTimer);
    const progress=Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)));
    progressTimer=window.setTimeout(()=>{
      if(!conversation||activeRecord!==id||dirty)return;
      const current=document.elementFromPoint(innerWidth/2,Math.min(130,innerHeight/2))?.closest<HTMLElement>(".ce-message");
      const message=conversation.messages[Number(current?.dataset.ceMessage)-1];
      const anchor=message?nodeEntries(conversation).find(e=>e.node===message)?.id:undefined;
      void editRecords([id],{progress,anchor}).catch(()=>showToast(strings.toastSaveFailed))},450);
  },{passive:true});
  dom.tocDialog.addEventListener("close", syncSidebar);
  required(card, "[data-close-dialog]").addEventListener("click", () => {
    if (wide.matches) {
      collapsed = true;
      syncSidebar();
      dom.btnToc.focus();
    }
  });

  function populateToc(): void {
    tocSource = new Map();
    const tree = conversation ? sections(conversation) : [];
    headings = tree
      .map((row) => document.getElementById(row.id))
      .filter((h): h is HTMLElement => !!h);
    const parents = new Set(tree.map((row) => row.parent));
    const folded = new Set<string>();
    function refreshBranches() {
      const hidden = new Set<string>();
      for (const [i, entry] of tree.entries()) {
        const hide = !!entry.parent && (folded.has(entry.parent) || hidden.has(entry.parent));
        (dom.tocList.children[i] as HTMLElement).hidden = hide;
        if (hide) hidden.add(entry.id);
      }
    }
    active = null;
    const fragment = document.createDocumentFragment();
    for (const heading of headings) {
      if (!heading.id) continue;
      const text = (heading.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      tocSource.set(heading.id, text);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "toc-link";
      button.dataset.ceTocTarget = heading.id;
      button.dataset.level = heading.dataset.ceLevel ?? "2";
      button.textContent = text;
      const row = document.createElement("div");
      row.className = "toc-row";
      row.append(button);
      if (parents.has(heading.id)) {
        const toggle = document.createElement("button");
        toggle.className = "toc-fold";
        toggle.textContent = "⌄";
        toggle.setAttribute("aria-label", (locale === "zh" ? "折叠或展开 " : "Toggle ") + text);
        toggle.setAttribute("aria-expanded", "true");
        toggle.onclick = () => {
          if (!folded.delete(heading.id)) folded.add(heading.id);
          toggle.setAttribute("aria-expanded", String(!folded.has(heading.id)));
          refreshBranches();
          trackSection();
        };
        row.append(toggle);
      }
      fragment.appendChild(row);
    }
    dom.tocList.replaceChildren(fragment);
    const hasHeadings = tocSource.size > 0;
    dom.tocList.hidden = !hasHeadings;
    dom.tocEmpty.hidden = hasHeadings;
    dom.btnToc.hidden = !conversation || !hasHeadings;
    syncSidebar();
  }

  function refreshTocText(): void {
    for (const button of dom.tocList.querySelectorAll<HTMLButtonElement>("[data-ce-toc-target]")) {
      const id = button.dataset.ceTocTarget;
      if (!id) continue;
      const heading = document.getElementById(id);
      const text = (heading?.textContent ?? tocSource.get(id) ?? "").replace(/\s+/g, " ").trim();
      if (text) {
        button.textContent = text;
        tocSource.set(id, text);
      }
    }
  }

  function openToc(): void {
    if (!conversation) return;
    closeMenus();
    refreshTocText();
    if (wide.matches) {
      collapsed = !sidebar.hidden;
      if (currentView !== "rendered") switchView("rendered");
      syncSidebar();
      return;
    }
    if (!dom.tocDialog.open) dom.tocDialog.showModal();
    syncSidebar();
    trackSection();
    const first = dom.tocList.querySelector<HTMLButtonElement>('.toc-row:not([hidden]) .toc-link[aria-current], .toc-row:not([hidden]) .toc-link:focus') ?? dom.tocList.querySelector<HTMLButtonElement>(".toc-link");
    first?.focus();
  }

  function jumpToHeading(id: string): void {
    const target = dom.article.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!target) return;
    if (currentView !== "rendered") switchView("rendered");
    target.scrollIntoView({
      block: "start",
      inline: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }

  // ---------- Search ----------

  function updateSearchCount(state: SearchState): void {
    if (!searchOpen) {
      setText(dom.searchCount, "");
      return;
    }
    if (!state.query.trim()) {
      setText(dom.searchCount, "");
      return;
    }
    if (state.total === 0) {
      setText(dom.searchCount, strings.searchNoResults);
      return;
    }
    const total = state.total >= LIMITS.maxSearchHits ? `${state.total}+` : String(state.total);
    setText(
      dom.searchCount,
      strings.searchCount(state.current + 1, state.total) + (total.endsWith("+") ? "+" : ""),
    );
  }

  function expandCollapsedForSearch(): void {
    for (const section of dom.article.querySelectorAll<HTMLElement>(".ce-message.is-collapsed")) {
      section.classList.remove("is-collapsed");
      const toggle = section.querySelector<HTMLButtonElement>(".ce-collapse-toggle");
      if (toggle) {
        toggle.textContent = getRenderLabels(locale).collapse;
        toggle.setAttribute("aria-expanded", "true");
      }
    }
  }

  function openSearch(): void {
    if (!conversation) return;
    showEntireDocument();
    closeMenus();
    if (currentView !== "rendered") switchView("rendered");
    expandCollapsedForSearch();
    searchOpen = true;
    dom.searchBar.hidden = false;
    if (!search) {
      search = createSearchHighlighter(dom.article, (state) => updateSearchCount(state));
    }
    dom.searchInput.focus();
    dom.searchInput.select();
    if (dom.searchInput.value.trim()) applySearch(dom.searchInput.value);
  }

  function applySearch(query: string): void {
    if (!search) return;
    if (!query.trim()) {
      search.clear();
      setText(dom.searchCount, "");
      return;
    }
    search.setQuery(query);
    updateSearchCount(search.state());
  }

  function closeSearch(): void {
    if (searchDebounce) clearTimeout(searchDebounce);
    if (search) search.clear();
    destroySearch();
  }

  // ---------- External images ----------

  function loadExternalImage(button: HTMLButtonElement, figure: HTMLElement): void {
    const rawSrc = figure.dataset.ceSrc ?? "";
    const labels = getRenderLabels(locale);
    const safe = sanitizeHref(rawSrc);
    if (!safe || !/^https?:\/\//i.test(safe)) {
      showToast(labels.imageBlocked);
      return;
    }
    const alt = figure.dataset.ceAlt ?? "";
    button.disabled = true;
    const note = figure.querySelector<HTMLElement>(".ce-media-error");
    note?.remove();
    const img = document.createElement("img");
    img.className = "ce-img";
    img.alt = alt;
    img.decoding = "async";
    img.setAttribute("referrerpolicy", "no-referrer");
    img.src = safe;
    img.addEventListener(
      "load",
      () => {
        figure.replaceChildren(img);
        figure.dataset.ceImageState = "loaded";
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        button.disabled = false;
        const error = document.createElement("span");
        error.className = "ce-media-error";
        error.textContent = labels.imageLoadFailed;
        figure.querySelector(".ce-media-error")?.remove();
        figure.querySelector(".ce-media")?.appendChild(error);
        showToast(strings.toastImageFailed);
      },
      { once: true },
    );
  }

  // ---------- Diagnostics ----------

  function renderDiagnostics(): void {
    if (!conversation) {
      dom.diagnosticsEmpty.hidden = false;
      dom.diagnosticsContent.hidden = true;
      return;
    }
    dom.diagnosticsEmpty.hidden = true;
    dom.diagnosticsContent.hidden = false;
    const grid = document.createDocumentFragment();
    const addRow = (label: string, value: string): void => {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      grid.append(dt, dd);
    };
    const conv = conversation;
    const grades: string[] = [];
    for (const message of conv.messages)
      walkBlocks(message.blocks, (b) => {
        if (b.type === "semantic" && b.interaction) grades.push(grade(b.interaction));
      });
    required(dom.exportMenu, '[data-export="interactive"]').hidden = !grades.length;
    addRow(locale === "zh" ? "交互" : "Interactions", grades.join(" · ") || "I0");
    addRow(strings.diagSource, formatName(conv.source.format));
    addRow(strings.diagAdapter, conv.source.adapter);
    const parseMs = parseTimings ? parseTimings.totalMs.toFixed(2) : "0";
    const renderMs = renderTimings ? renderTimings.renderMs.toFixed(2) : "0";
    const parseDetail = parseTimings
      ? ` (${locale === "zh" ? "检测" : "detect"} ${parseTimings.detectMs.toFixed(2)} / ${
          locale === "zh" ? "解析" : "parse"
        } ${parseTimings.parseMs.toFixed(2)} / ${locale === "zh" ? "规范化" : "normalize"} ${parseTimings.normalizeMs.toFixed(2)})`
      : "";
    addRow(
      strings.diagTimings,
      `${strings.diagParseMs(parseMs)}${parseDetail} · ${strings.diagRenderMs(renderMs)} · ${strings.diagTotalMs(
        (Number(parseMs) + Number(renderMs)).toFixed(2),
      )}`,
    );
    const statsParts = [
      strings.metaMessages(conv.stats.messageCount),
      `${conv.stats.blockCount} ${locale === "zh" ? "块" : "blocks"}`,
      `${conv.stats.headingCount} ${locale === "zh" ? "标题" : "headings"}`,
      `${conv.stats.codeBlockCount} ${locale === "zh" ? "代码块" : "code"}`,
      `${conv.stats.mathCount} ${locale === "zh" ? "公式" : "math"}`,
      `${conv.stats.tableCount} ${locale === "zh" ? "表格" : "tables"}`,
      `${conv.stats.mermaidCount} ${locale === "zh" ? "流程图" : "mermaid"}`,
      `${conv.stats.imageCount} ${locale === "zh" ? "图片" : "images"}`,
    ];
    addRow(strings.diagStats, statsParts.join(" · "));
    if(infoTab==="diagnostics"){
      const evidence=readingEvidence(conv);
      const zh=locale==="zh";
      addRow(zh?"结构":"Structure",[
        (zh?"明确 ":"Explicit ")+evidence.exact,
        (zh?"恢复 ":"Recovered ")+evidence.reconstructed,
        (zh?"部分 ":"Partial ")+evidence.partial,
        (zh?"未知 ":"Unknown ")+evidence.unknown,
      ].join(" · "));
      addRow(zh?"缺失的来源链接":"Missing source links",String(evidence.missingCount));
      addRow(zh?"导出范围":"Export scope",zh?"阅读格式保留可见内容，JSON 保留结构和诊断。":"Reading formats keep visible content. JSON retains structure and diagnostics.");
      const details=el<HTMLDetailsElement>("citation-review");
      details.hidden=!evidence.citations.length;
      required(details,"summary").textContent=(zh?"引用详情":"Source details")+" · "+evidence.citations.length;
      const list=required(details,"ul");
      list.replaceChildren();
      details.ontoggle=()=>{
        if(!details.open||list.childElementCount)return;
        const rows=document.createDocumentFragment();
        for(const ref of evidence.citations){
          const li=document.createElement("li");
          li.textContent=[ref.position,ref.name,ref.urls.length+"/"+ref.total+(zh?" 条链接":" links"),ref.rule].filter(Boolean).join(" · ");
          for(const url of ref.urls){
            const link=document.createElement("a");
            link.href=url;
            link.target="_blank";
            link.rel="noopener noreferrer nofollow";
            link.textContent=url;
            li.append(document.createElement("br"),link);
          }
          rows.append(li);
        }
        list.append(rows);
      };
      if(details.open)details.dispatchEvent(new Event("toggle"));
      dom.diagGrid.replaceChildren(grid);
      const change=(next:Conversation,revert=false)=>{
        if(conversation!==conv||pending||invalid||dirty||composing){
          showToast(locale==="zh"?"请先保存编辑":"Save your edits first")
          return
        }
        if (revert) recoveryUndo.pop();
        else {
          recoveryUndo.push({before:conv,after:next});
          if (recoveryUndo.length>32) recoveryUndo.shift();
        }
        resetEditor(next)
        conversation=next
        updateRawPane()
        dom.infoDialog.close()
        switchView("rendered")
        void renderCurrent()
      }
      const entry=recoveryUndo.at(-1);
      const prior=entry?.after===conv?entry.before:undefined;
      review(el("adaptive-review"),conv,locale==="zh",change,(message,index)=>{
        dom.infoDialog.close()
        switchView("rendered")
        const target=document.getElementById("ce-msg-body-"+(message+1))?.children.item(index)
        if(target instanceof HTMLElement){
          target.tabIndex=-1
          target.focus()
          target.scrollIntoView({block:"center"})
        }
      },prior?()=>change(prior,true):undefined)
    }
    renderDiagnosticList(
      dom.diagParseList,
      conv.diagnostics.filter((d) => !renderIssues.list().some((r) => r.code === d.code)),
    );
    renderDiagnosticList(dom.diagRenderList, renderIssues.list());
  }

  function renderDiagnosticList(container: HTMLElement, items: readonly Diagnostic[]): void {
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "info-empty";
      empty.textContent = strings.diagNoIssues;
      container.replaceChildren(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement("div");
      row.className = `diag-item diag-item--${item.severity}`;
      const head = document.createElement("div");
      head.className = "diag-item-head";
      const message = document.createElement("span");
      message.textContent = localizeDiagnostic(item, locale);
      const code = document.createElement("span");
      code.className = "diag-code";
      code.textContent = item.count > 1 ? `${item.code} ×${item.count}` : item.code;
      head.append(message, code);
      row.appendChild(head);
      if (item.detail) {
        const detail = document.createElement("div");
        detail.className = "diag-detail";
        detail.textContent = item.detail;
        row.appendChild(detail);
      }
      fragment.appendChild(row);
    }
    container.replaceChildren(fragment);
  }

  function diagnosticsPayload(): Record<string, unknown> {
    const conv = conversation;
    return {
      generatedAt: new Date().toISOString(),
      source: conv
        ? {
            format: conv.source.format,
            adapter: conv.source.adapter,
            hasHtml: conv.source.hasHtml,
            hasText: conv.source.hasText,
            htmlChars: conv.source.htmlChars,
            textChars: conv.source.textChars,
          }
        : null,
      timings: { parse: parseTimings, render: renderTimings },
      stats: conv?.stats ?? null,
      evidence: conv ? readingEvidence(conv) : null,
      diagnostics: conv?.diagnostics ?? [],
      renderIssues: renderIssues.list(),
    };
  }

  // ---------- Dialogs ----------

  function openDialog(dialog: HTMLDialogElement): void {
    closeMenus();
    if (!dialog.open) dialog.showModal();
  }

  function closeAllDialogsExcept(keep: HTMLDialogElement | null): void {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
      if (dialog !== keep) dialog.close();
    }
  }

  function selectInfoTab(tab: InfoTab): void {
    infoTab = tab;
    const mapping: Array<[HTMLButtonElement, HTMLElement, InfoTab]> = [
      [el<HTMLButtonElement>("info-tab-guide"), el("info-panel-guide"), "guide"],
      [el<HTMLButtonElement>("info-tab-diagnostics"), el("info-panel-diagnostics"), "diagnostics"],
      [el<HTMLButtonElement>("info-tab-about"), el("info-panel-about"), "about"],
    ];
    for (const [button, panel, name] of mapping) {
      const active = name === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      panel.hidden = !active;
    }
    if (tab === "diagnostics") {
      renderDiagnostics();
      refreshInspector();
    }
  }

  function openInfo(tab: InfoTab = "guide"): void {
    selectInfoTab(tab);
    openDialog(dom.infoDialog);
  }

  function openIrDialog(): void {
    if (!conversation) return;
    dom.irPre.textContent = conversationToJson(conversation, true);
    openDialog(dom.irDialog);
  }

  function openPasteDialog(): void {
    dom.pasteTextarea.value = "";
    openDialog(dom.pasteDialog);
    setTimeout(() => dom.pasteTextarea.focus(), 0);
  }

  function askConfirm(message: string): Promise<boolean> {
    dom.confirmMessage.textContent = message;
    if (confirmResolve) {
      confirmResolve(false);
      confirmResolve = null;
    }
    return new Promise<boolean>((resolve) => {
      confirmResolve = resolve;
      openDialog(dom.confirmDialog);
      dom.confirmOk.focus();
    });
  }

  function settleConfirm(ok: boolean): void {
    const resolve = confirmResolve;
    confirmResolve = null;
    if (dom.confirmDialog.open) dom.confirmDialog.close();
    resolve?.(ok);
  }

  // ---------- Sessions ----------
  el("backup-local").onclick=async()=>{
    const out=el("backup-state");
    try{
      const all=await records();
      if(!all.length)throw Error(strings.sessionsEmpty);
      const {backup}=await import("./backup");
      downloadFile({filename:"workstation.cebackup",mime:"application/zip",content:await backup(all)});
      out.textContent=String(all.length)+" OK";
    }catch(e){out.textContent=(e as Error).message}
  };
  const restoreFile=el<HTMLInputElement>("restore-local");
  restoreFile.onchange=async()=>{
    const file=restoreFile.files?.[0],out=el("backup-state");restoreFile.value="";
    if(!file)return;
    try{
      if(file.size>LIMITS.maxArchiveBytes)throw Error("Backup limit");
      const {restoreBackup}=await import("./backup");
      const count=await restoreBackup(new Uint8Array(await file.arrayBuffer()));
      await updateSessionsCount();out.textContent=String(count)+" OK";
    }catch(e){out.textContent=(e as Error).message}
  };

  async function updateSessionsCount(){
    const token=++libraryEpoch;
    try{
      libraryReady??=migrate().catch(error=>{libraryReady=undefined;showToast(strings.toastSaveFailed+" · "+error.message)});
      await libraryReady;
      const next=await records();
      if(token!==libraryEpoch)return;
      sessions=next;
    }catch{showToast(strings.toastSaveFailed);return}
    const count=sessions.filter(s=>!s.removed).length;
    dom.sessionsCount.hidden = count === 0;
    dom.sessionsCount.textContent = String(count);
    dom.btnEmptySessions.hidden = sessions.length===0;
    dom.btnEmptySessions.textContent =
      count > 0 ? `${strings.emptySessions} (${count})` : strings.emptySessions;
    if(sessionsDialogIsOpen())renderSessionsDialog();
  }

  function sessionsDialogIsOpen(): boolean {
    return dom.sessionsDialog.open;
  }

  function renderSessionsDialog(): void {
    const visible=sessions.filter(s=>s.removed===trash);
    dom.sessionsEmpty.hidden=visible.length>0;
    dom.sessionsDeleteAll.hidden=!visible.length||trash;
    const tools=el("library-tools");
    const toggle=document.createElement("button");
    toggle.textContent=trash?(locale==="zh"?"返回资料库":"Library"):(locale==="zh"?"回收站":"Trash");
    toggle.onclick=()=>{trash=!trash;renderSessionsDialog()};
    tools.replaceChildren(toggle);
    function renderRow(session:RecordInfo){
      const item = document.createElement("div");
      item.className = "session-item";
      const main = document.createElement("div");
      main.className = "session-main";
      const title = document.createElement("p");
      title.className = "session-title";
      title.textContent = session.title.trim() || strings.untitled;
      const meta = document.createElement("p");
      meta.className = "session-meta";
      meta.textContent = strings.sessionsMeta(
        session.source,
        session.count,
        `${strings.sessionsSavedAt} ${formatTime(session.date, locale)}`,
      );
      main.append(title, meta);
      const actions = document.createElement("div");
      actions.className = "session-actions";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "button button--primary button--small";
      open.dataset.sessionAction = "open";
      open.dataset.sessionId = session.id;
      open.textContent = strings.sessionsOpen;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button--danger-quiet button--small";
      remove.dataset.sessionAction = "delete";
      remove.dataset.sessionId = session.id;
      remove.textContent = strings.sessionsDelete;
      if(trash){
        open.textContent=locale==="zh"?"恢复":"Restore";open.dataset.sessionAction="restore";
        remove.textContent=locale==="zh"?"永久删除":"Purge";remove.dataset.sessionAction="purge";
      }
      actions.append(open, remove);
      if(!trash&&session.versions.length>1){
        const versions=document.createElement("select");
        versions.setAttribute("aria-label","历史 / History");
        session.versions.forEach((v,i)=>{versions.add(new Option((i+1)+" · "+v.time,String(i)))});
        versions.selectedIndex=session.versions.length-1;
        versions.onchange=()=>{open.dataset.revision=versions.value};
        main.append(versions);
      }
      item.append(main, actions);
      return {item,main};
    }
    if(trash){
      dom.sessionsList.replaceChildren();
      for(const session of visible)dom.sessionsList.append(renderRow(session).item);
      return;
    }
    libraryTools(tools,visible,updateSessionsCount,renderRow,dom.sessionsList,async (doc,parents,files)=>{
      if(dirty&&!await askConfirm(discard()))return;
      await setConversation({conversation:doc,timings:{detectMs:0,normalizeMs:0,parseMs:0,totalMs:0}},files);
      related=parents;
      dirty=true;
    });

  }

  function openSessionsDialog(): void {
    trash=false;
    void updateSessionsCount();
    renderSessionsDialog();
    openDialog(dom.sessionsDialog);
  }

  async function openSavedSession(id:string,revision?:number,term?:string){
    const session=sessions.find(item=>item.id===id);
    if(!session||dirty&&!(await askConfirm(discard())))return;
    try{
      const {result,assets,raw}=await loadRecord(session,revision);
      formats.clear();inspectionError="";dom.irPre.textContent="";
      await setConversation(result,assets,id);
      const anchor=session.anchor&&session.versions.at(-1)?.doc===session.versions[revision??session.versions.length-1].doc
        ? nodeEntries(result.conversation).find(e=>e.id===session.anchor&&e.kind.startsWith("message:")):undefined;
      if(anchor||session.progress)showEntireDocument();
      if(term){dom.searchInput.value=term;openSearch()}
      else if(anchor)dom.article.querySelectorAll<HTMLElement>(".ce-message")[result.conversation.messages.indexOf(anchor.node as typeof result.conversation.messages[number])]?.scrollIntoView();
      else if(session.progress)window.scrollTo(0,Math.max(0,document.documentElement.scrollHeight-innerHeight)*session.progress);
      refreshInspector();
      showToast(raw?strings.toastLoaded:strings.toastRestoredNoHtml);
    }catch(error){showToast((error as Error).message)}
  }

  // ---------- Menus ----------

  function closeMenus(): void {
    dom.exportMenu.hidden = true;
    dom.moreMenu.hidden = true;
    dom.btnExport.setAttribute("aria-expanded", "false");
    dom.btnMore.setAttribute("aria-expanded", "false");
  }

  function toggleMenu(menu: HTMLElement, trigger: HTMLButtonElement): void {
    const willOpen = menu.hidden;
    closeMenus();
    if (!willOpen) return;
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const first = menu.querySelector<HTMLButtonElement>(".menu-item");
    first?.focus();
  }

  // ---------- Exports ----------

  const output=outputSettings(()=>conversation,()=>locale,showToast);
  function sendOutput(action:string){
    closeMenus();
    if(action==="pdf"&&currentView!=="rendered")switchView("rendered");
    void output.send(action).catch(e=>showToast(strings.toastExportFailed+" · "+e.message));
  }

  async function copyMarkdown(): Promise<void> {
    if (!conversation) {
      showToast(strings.toastNoMarkdown);
      return;
    }
    closeMenus();
    let ok=false;
    try{ok=await copyToClipboard(conversationToMarkdown(output.scope(), { locale }))}
    catch(error){showToast((error as Error).message);return}
    showToast(ok ? strings.toastCopied : strings.toastCopyFailed);
  }

  async function copyPlainText(): Promise<void> {
    if (!conversation) {
      showToast(strings.toastNoMarkdown);
      return;
    }
    closeMenus();
    const ok = await copyToClipboard(conversationToPlainText(conversation));
    showToast(ok ? strings.toastCopied : strings.toastCopyFailed);
  }

  let saving=false;
  async function saveToLocal(){
    if(!conversation||saving)return;
    closeMenus();
    saving=true;
    const current=conversation,source=last.value;
    try{
      const item=await prepare(current,output.files(),output.includeOriginal(),activeRecord);
      item.info.related=related;
      await commit([item]);
      await updateSessionsCount();
      if(current===conversation&&source===last.value){
        activeRecord=item.info.id;dirty=false;recovery.clear();
        if(draft)saved=source;
        status();
      }
      showToast(strings.toastSaved);
    }catch(error){showToast(strings.toastSaveFailed+" · "+(error as Error).message)}
    finally{saving=false}
  }

  async function clearWithConfirm(): Promise<void> {
    if (!conversation) return;
    closeMenus();
    const ok = await askConfirm(dirty ? discard() : strings.confirmClear);
    if (ok) clearConversation();
  }

  // ---------- Clipboard ----------

  async function pasteFromClipboard(): Promise<void> {
    closeMenus();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === "function") {
        try {
          const items = await navigator.clipboard.read();
          let html = "";
          let text = "";
          const types = new Map<string, string>();
          for (const item of items.slice(0, 8)) {
            for (const type of item.types.slice(0, 32)) {
              types.set(type, "");
              if (type === "text/html" || type === "text/plain") continue;
              try {
                const blob = await item.getType(type);
                types.set(
                  type,
                  blob.size <= 1000000 && /^(text\/|application\/json)/.test(type)
                    ? await blob.text()
                    : blob.size + " B",
                );
              } catch {
                types.set(type, "—");
              }
            }
            if (!html && item.types.includes("text/html")) {
              try {
                html = await (await item.getType("text/html")).text();
              } catch {
                // ignore unreadable MIME type
              }
            }
            if (!text && item.types.includes("text/plain")) {
              try {
                text = await (await item.getType("text/plain")).text();
              } catch {
                // ignore unreadable MIME type
              }
            }
          }
          if (html.trim() || text.trim()) {
            await handleInput({ html, text }, types);
            return;
          }
          if (types.size) inspectUnsupported(types);
        } catch {
          // fall through to readText or manual dialog
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
        try {
          const text = await navigator.clipboard.readText();
          if (text.trim()) {
            await handleInput({ html: "", text });
            return;
          }
          showToast(strings.toastEmptyPaste);
          openPasteDialog();
          return;
        } catch {
          // fall through to manual dialog
        }
      }
    } catch {
      // fall through to manual dialog
    }
    showToast(strings.toastClipboardUnavailable);
    openPasteDialog();
  }

  // ---------- Event bindings ----------

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  document.addEventListener("paste", (event) => {
    if (event.defaultPrevented) return;
    if (isEditableTarget(event.target)) return;
    if (document.querySelector("dialog[open]")) return;
    const data = event.clipboardData;
    if (!data) return;
    const html = data.getData("text/html") || "";
    const text = data.getData("text/plain") || "";
    const types = new Map<string, string>();
    for (const type of Array.from(data.types ?? []).slice(0, 32)) {
      if (type === "text/html" || type === "text/plain") continue;
      const value = data.getData(type);
      types.set(type, value.length <= 1000000 ? value : "…");
    }
    if (!html.trim() && !text.trim()) {
      if (types.size) inspectUnsupported(types);
      return;
    }
    event.preventDefault();
    void handleInput({ html, text }, types);
  });

  document.addEventListener("keydown", (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if(mod&&event.key.toLowerCase()==="a"&&currentView==="rendered"&&!isEditableTarget(event.target))showEntireDocument();
    if (mod && !event.altKey && event.key.toLowerCase() === "f" && conversation) {
      event.preventDefault();
      openSearch();
      return;
    }
    if (event.key === "Escape") {
      if (!dom.exportMenu.hidden || !dom.moreMenu.hidden) {
        const wasExport = !dom.exportMenu.hidden;
        closeMenus();
        (wasExport ? dom.btnExport : dom.btnMore).focus();
        return;
      }
      if (searchOpen && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        closeSearch();
        dom.btnSearch.focus();
      }
    }
  });

  document.addEventListener("click", (event) => {
    const target = event.target as Node;
    if (
      !dom.exportMenu.hidden &&
      !dom.exportMenu.contains(target) &&
      !dom.btnExport.contains(target)
    ) {
      dom.exportMenu.hidden = true;
      dom.btnExport.setAttribute("aria-expanded", "false");
    }
    if (!dom.moreMenu.hidden && !dom.moreMenu.contains(target) && !dom.btnMore.contains(target)) {
      dom.moreMenu.hidden = true;
      dom.btnMore.setAttribute("aria-expanded", "false");
    }
  });

  for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog.dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      if (dialog === dom.confirmDialog && confirmResolve) {
        const resolve = confirmResolve;
        confirmResolve = null;
        resolve(false);
      }
      if (dialog === dom.infoDialog) {
        const trigger = dom.btnInfo;
        if (document.activeElement === document.body) trigger.focus();
      }
    });
  }

  for (const closer of document.querySelectorAll<HTMLElement>("[data-close-dialog]")) {
    closer.addEventListener("click", () => {
      closer.closest("dialog")?.close();
    });
  }

  dom.skipLink.addEventListener("click", () => el("main").focus());
  dom.btnInfo.addEventListener("click", () => openInfo("guide"));
  dom.btnToc.addEventListener("click", openToc);
  dom.btnSearch.addEventListener("click", () => {
    if (searchOpen) {
      dom.searchInput.focus();
    } else {
      openSearch();
    }
  });
  dom.btnExport.addEventListener("click", () => toggleMenu(dom.exportMenu, dom.btnExport));
  dom.btnMore.addEventListener("click", () => {
    updateSessionsCount();
    toggleMenu(dom.moreMenu, dom.btnMore);
  });

  dom.exportMenu.addEventListener("click", (event) => {
    const item = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-export]");
    if (!item) return;
    if (!flushDraft()) return;
    const action = item.dataset.export;
    if (action === "copy-md") void copyMarkdown();
    else if(action)sendOutput(action);
  });

  dom.moreMenu.addEventListener("click", async (event) => {
    const item = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-more]");
    if (!item) return;
    const action = item.dataset.more;
    if (action !== "clear" && action !== "sessions" && !flushDraft()) return;
    if(action==="organize")showEntireDocument();
    if(action==="load-media"&&conversation){
      closeMenus();
      const current=conversation;
      const buttons=Array.from(dom.article.querySelectorAll<HTMLButtonElement>("[data-ce-image-load]:enabled"));
      if(!buttons.length)return;
      if(await askConfirm(locale==="zh"?"向外部站点请求本文档的 "+buttons.length+" 张图片，会暴露 IP 地址。继续？":"Request "+buttons.length+" remote images in this document? This shares your IP address.")&&current===conversation)
        for(const button of buttons)if(button.isConnected)button.click();
    }else if(action==="organize"&&conversation){
      closeMenus();
      const current=conversation;
      organize(current,(next,independent)=>{
        if(current!==conversation)return;
        if(independent){
          related=activeRecord?[activeRecord]:[];
          activeRecord=undefined;output.reset();formats.clear();
        }
        resetEditor(next);conversation=next;dirty=true;
        el<HTMLDialogElement>("organize").close();
        switchView("rendered");updateDocumentMeta();updateRawPane();void renderCurrent();
      },async(a,b)=>{await saveSplit(a,b,activeRecord,output.files());await updateSessionsCount();showToast(strings.toastSaved)});
    }else if (action === "ir") {
      closeMenus();
      openIrDialog();
    } else if (action === "copy-md") void copyMarkdown();
    else if (action === "copy-text") void copyPlainText();
    else if (action === "save") saveToLocal();
    else if (action === "sessions") {
      closeMenus();
      openSessionsDialog();
    } else if (action === "print") sendOutput("pdf");
    else if (action === "clear") void clearWithConfirm();
  });

  for (const menu of [dom.exportMenu, dom.moreMenu]) {
    menu.addEventListener("keydown", (event) => {
      const items = Array.from(
        menu.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled):not([hidden])"),
      );
      if (!items.length) return;
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[(index + 1) % items.length].focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[(index - 1 + items.length) % items.length].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        const trigger = menu === dom.exportMenu ? dom.btnExport : dom.btnMore;
        closeMenus();
        trigger.focus();
      } else if (event.key === "Tab") {
        closeMenus();
      }
    });
  }

  dom.btnEmptySessions.addEventListener("click", openSessionsDialog);
  dom.btnPaste.addEventListener("click", () => void pasteFromClipboard());
  dom.btnEmptyManual.addEventListener("click", openPasteDialog);
  dom.btnReplace.addEventListener("click", () => void pasteFromClipboard());

  dom.pasteCancel.addEventListener("click", () => dom.pasteDialog.close());
  dom.pasteLoad.addEventListener("click", async () => {
    const value = dom.pasteTextarea.value;
    if (!value.trim()) {
      showToast(strings.toastEmptyPaste);
      dom.pasteTextarea.focus();
      return;
    }
    const ok = await handleInput({ html: "", text: value });
    if (ok) {
      dom.pasteDialog.close();
      dom.pasteTextarea.value = "";
    }
  });
  dom.pasteTextarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      dom.pasteLoad.click();
    }
  });

  dom.tabRendered.addEventListener("click", () => switchView("rendered"));
  el("tab-edit").addEventListener("click", () => switchView("edit"));
  dom.tabRaw.addEventListener("click", () => switchView("raw"));
  dom.viewSwitch.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const views: ViewMode[] = ["rendered", "edit", "raw"];
    const next = views[(views.indexOf(currentView) + (event.key === "ArrowRight" ? 1 : 2)) % 3];
    switchView(next);
    el("tab-" + currentView).focus();
  });
  dom.rawTabText.addEventListener("click", () => applyRawTab("text"));
  dom.rawTabHtml.addEventListener("click", () => {
    if (!dom.rawTabHtml.disabled) applyRawTab("html");
  });
  dom.btnCopyRaw.addEventListener("click", async () => {
    if (!conversation) return;
    const source = original ?? conversation;
    const value = (capturedInput(source) ?? source.source.raw)[rawTab];
    if (!value.trim()) {
      showToast(strings.toastEmptyPaste);
      return;
    }
    const ok = await copyToClipboard(value);
    showToast(ok ? strings.toastCopied : strings.toastCopyFailed);
  });

  dom.tocList.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
      "[data-ce-toc-target]",
    );
    if (!button) return;
    const id = button.dataset.ceTocTarget;
    dom.tocDialog.close();
    if (id) jumpToHeading(id);
  });

  dom.article.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (!target) return;
    const imageButton = target.closest<HTMLButtonElement>("[data-ce-image-load]");
    if (imageButton) {
      const figure = imageButton.closest<HTMLElement>(".ce-image--external");
      if (figure) loadExternalImage(imageButton, figure);
      return;
    }
    const actionButton = target.closest<HTMLButtonElement>("[data-ce-action]");
    if (!actionButton || !conversation) return;
    const action = actionButton.dataset.ceAction;
    const index = Number(actionButton.dataset.ceMessageIndex ?? "-1");
    const message = conversation.messages[index];
    if (!message) return;
    if (action === "copy-message") {
      void copyToClipboard(messageToMarkdown(message)).then((ok) => {
        showToast(ok ? strings.toastCopiedMessage : strings.toastCopyFailed);
      });
    } else if (action === "toggle-collapse") {
      const section = actionButton.closest<HTMLElement>(".ce-message");
      if (!section) return;
      const collapsed = section.classList.toggle("is-collapsed");
      const labels = getRenderLabels(locale);
      actionButton.textContent = collapsed ? labels.expand : labels.collapse;
      actionButton.setAttribute("aria-expanded", String(!collapsed));
    }
  });

  // Search controls
  dom.searchInput.addEventListener("input", () => {
    const value = dom.searchInput.value;
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => applySearch(value), 110);
  });
  dom.searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) search?.prev();
      else search?.next();
      if (search) updateSearchCount(search.state());
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeSearch();
      dom.btnSearch.focus();
    }
  });
  dom.searchNext.addEventListener("click", () => {
    search?.next();
    if (search) updateSearchCount(search.state());
  });
  dom.searchPrev.addEventListener("click", () => {
    search?.prev();
    if (search) updateSearchCount(search.state());
  });
  dom.searchClose.addEventListener("click", () => {
    closeSearch();
    dom.btnSearch.focus();
  });

  // Info dialog tabs
  dom.infoTabs.addEventListener("click", (event) => {
    const tab = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-info-tab]");
    if (!tab) return;
    selectInfoTab(tab.dataset.infoTab as InfoTab);
  });
  dom.infoTabs.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const order: InfoTab[] = ["guide", "diagnostics", "about"];
    const nextIndex =
      (order.indexOf(infoTab) + (event.key === "ArrowRight" ? 1 : -1) + order.length) %
      order.length;
    const next = order[nextIndex];
    selectInfoTab(next);
    document.getElementById(`info-tab-${next}`)?.focus();
  });
  dom.btnCopyDiagnostics.addEventListener("click", async () => {
    const ok = await copyToClipboard(JSON.stringify(diagnosticsPayload(), null, 2));
    showToast(ok ? strings.diagCopied : strings.toastCopyFailed);
  });

  for (const button of dom.localeButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.locale;
      if (next === "zh" || next === "en") setLocale(next);
    });
  }

  async function moveToTrash(){
    if(!await askConfirm(strings.confirmDeleteAll))return;
    try{
      await editRecords(sessions.map(s=>s.id),{removed:true});
      activeRecord=undefined;
      await updateSessionsCount();showToast(strings.toastAllDeleted);
    }catch{showToast(strings.toastSaveFailed)}
  }
  dom.btnDeleteAllLocal.addEventListener("click",moveToTrash);

  // IR dialog copy
  dom.irCopy.addEventListener("click", async () => {
    const ok = await copyToClipboard(dom.irPre.textContent ?? "");
    showToast(ok ? strings.toastCopied : strings.toastCopyFailed);
  });

  dom.sessionsList.addEventListener("click",async event=>{
    const data=(event.target as Element)?.closest<HTMLButtonElement>("[data-session-action]")?.dataset;
    const id=data?.sessionId;
    if(!id)return;
    if(data.sessionAction==="open")return openSavedSession(id,data.revision===undefined?undefined:Number(data.revision),data.term);
    try{
      if(data.sessionAction==="purge"){
        if(!await askConfirm("永久删除该记录及历史？ / Permanently erase all revisions?"))return;
        await purge(new Set([id]));
      }else{
        const remove=data.sessionAction==="delete";
        if(remove&&!await askConfirm(strings.confirmDeleteSession))return;
        await editRecords([id],{removed:remove});
      }
      if(id===activeRecord)activeRecord=undefined;
      await updateSessionsCount();
    }catch{showToast(strings.toastSaveFailed)}
  });
  dom.sessionsDeleteAll.addEventListener("click",moveToTrash);

  // Confirm dialog
  dom.confirmOk.addEventListener("click", () => settleConfirm(true));
  dom.confirmCancel.addEventListener("click", () => settleConfirm(false));

  // PWA notifications from main.ts
  window.addEventListener("chat-exportable:offline-ready", () => {
    offlineReady = true;
    setText(dom.statusText, strings.statusOfflineReady);
    setText(dom.aboutOfflineValue, strings.aboutOfflineReady);
  });
  window.addEventListener("online", () => {
    if (offlineReady) setText(dom.statusText, strings.statusOfflineReady);
  });
  window.addEventListener("offline", () => {
    if (offlineReady) setText(dom.statusText, strings.statusOfflineReady);
  });

  let closedDetails: HTMLDetailsElement[] = [];
  window.addEventListener("beforeprint", () => {
    closedDetails = Array.from(
      dom.article.querySelectorAll<HTMLDetailsElement>("details:not([open])"),
    );
    for (const item of closedDetails) item.open = true;
  });
  window.addEventListener("afterprint", () => {
    for (const item of closedDetails) item.open = false;
  });
  // Initial paint
  updateStaticTexts();
  showEmptyViewState();
  updateSessionsCount();
  renderDiagnostics();
  setText(dom.aboutVersionValue, APP_VERSION);

  // Expose a tiny read-only diagnostic hook for E2E and benchmarks.
  Object.defineProperty(window, "__chatExportable", {
    value: {
      version: APP_VERSION,
      getState: () => ({
        hasConversation: Boolean(conversation),
        format: conversation?.source.format ?? null,
        adapter: conversation?.source.adapter ?? null,
        renderMs: renderTimings?.renderMs ?? null,
        parseMs: parseTimings?.totalMs ?? null,
        codeBlocksHighlighted: renderTimings?.codeBlocksHighlighted ?? 0,
        codeBlocksPlain: renderTimings?.codeBlocksPlain ?? 0,
        mermaidRendered: renderTimings?.mermaidRendered ?? 0,
        mermaidFailed: renderTimings?.mermaidFailed ?? 0,
        mathRendered: renderTimings?.mathRendered ?? 0,
      }),
    },
    configurable: false,
    writable: false,
  });
}
