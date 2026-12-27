import {
  editField,
  messageFields,
  richMessage,
  editMessage,
  mergeDocuments,
  redact,
} from "../core/workstation";
import { selectDocument, type Asset } from "../export/material";
import { acquire } from "../core/acquisition";
import { capturedInput } from "../core/evidence";
import { blocksToMarkdown } from "../core/serialize/toMarkdown";
import { LIMITS } from "../core/limits";
import {
  commit,
  prepare,
  editRecords,
  loadRecord,
  createCatalog,
  type Hit,
  type RecordInfo,
} from "./library";
import { downloadFile } from "../export/files";
import type { Conversation, Role } from "../core/types";

const t = (zh: string, en: string) => (document.documentElement.lang.startsWith("zh") ? zh : en);
function button(text: string, run: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = run;
  return b;
}
export function organize(
  doc: Conversation,
  apply: (c: Conversation, independent: boolean) => void,
  split: (a: Conversation, b: Conversation) => Promise<void>,
) {
  const dialog = document.getElementById("organize") as HTMLDialogElement;
  const byId = (id: string) => dialog.querySelector<HTMLInputElement>("#" + id)!;
  const picker = dialog.querySelector<HTMLSelectElement>("#turn")!;
  const title = byId("work-title"),
    body = byId("work-text"),
    role = byId("work-role"),
    error = byId("work-error");
  title.value = doc.title;
  error.textContent = "";
  picker.replaceChildren(
    ...doc.messages.map((m, i) => new Option(String(i + 1) + " · " + m.role, String(i))),
  );
  let before = "";
  const node = dialog.querySelector<HTMLSelectElement>("#work-node")!;
  let fields: ReturnType<typeof messageFields> = [];
  const undo: Conversation[] = [],
    redo: Conversation[] = [];
  function select() {
    before = body.value = fields[node.selectedIndex]?.text ?? "";
    body.disabled = !fields.length;
  }
  node.onchange = select;
  function update() {
    const m = doc.messages[picker.selectedIndex];
    role.value = m.role;
    const rich = richMessage(m);
    node.parentElement!.hidden = !rich;
    fields = rich ? messageFields(doc, picker.selectedIndex) : [];
    node.replaceChildren(
      ...fields.map(
        (f) =>
          new Option(
            f.kind + " · " + f.text.slice(0, 44),
            f.id + (f.labelIndex === undefined ? "" : "/" + f.labelIndex),
          ),
      ),
    );
    if (rich) select();
    else {
      body.disabled = false;
      before = body.value = blocksToMarkdown(m.blocks);
    }
    byId("work-undo").disabled = !undo.length;
    byId("work-redo").disabled = !redo.length;
    byId("work-stage").disabled = !fields.length;
  }
  function stage() {
    if (!fields.length || before === body.value) return;
    const selectedRole = role.value;
    const id = node.value;
    const change = editField(doc, fields[node.selectedIndex], body.value);
    undo.push(doc);
    if (undo.length > 16) undo.shift();
    redo.length = 0;
    doc = change.after;
    update();
    role.value = selectedRole;
    node.value = id;
    select();
    error.textContent =
      t("已暂存，受影响节点 ", "Staged · affected nodes ") + change.affected.join(", ");
  }
  update();
  picker.onchange = update;
  const save = (move = 0) => {
    const selectedRole = role.value as Role;
    stage();
    apply(
      editMessage(
        doc,
        picker.selectedIndex,
        selectedRole,
        title.value,
        body.value !== before ? body.value : undefined,
        move,
      ),
      false,
    );
  };
  const raw = capturedInput(doc);
  byId("work-reparse").disabled = !raw;
  dialog.onclick = async (event) => {
    const id = (event.target as Element).closest("button")?.id;
    try {
      if (id === "work-stage") stage();
      else if (id === "work-undo" || id === "work-redo") {
        const back = id === "work-undo";
        const previous = (back ? undo : redo).pop();
        if (previous) {
          (back ? redo : undo).push(doc);
          doc = previous;
          update();
          error.textContent = "";
        }
      } else if (id === "work-apply") save();
      else if (id === "work-up") save(-1);
      else if (id === "work-down") save(1);
      else if (id === "work-reparse" && raw) apply(acquire(raw).conversation, true);
      else if (id === "work-redact") apply(redact(doc), true);
      else if (id === "work-dedupe") apply(mergeDocuments([doc], true), true);
      else if (id === "work-split") {
        const i = picker.selectedIndex + 1;
        if (i >= doc.messages.length) throw Error("Choose an earlier message / 请选择非末条消息");
        await split(
          selectDocument(doc, "1-" + i),
          selectDocument(doc, i + 1 + "-" + doc.messages.length),
        );
        dialog.close();
      }
    } catch (e) {
      error.textContent = (e as Error).message;
    }
  };
  dialog.showModal();
}
export function libraryTools(
  tools: HTMLElement,
  items: RecordInfo[],
  refresh: () => Promise<void>,
  render: (item: RecordInfo) => { item: HTMLElement; main: HTMLElement },
  list: HTMLElement,
  open: (doc: Conversation, related: string[], files: Asset[]) => Promise<void>,
) {
  const query = document.createElement("input"),
    sort = document.createElement("select"),
    status = document.createElement("output");
  query.type = "search";
  query.placeholder = t("全文、标签、来源、日期", "Search");
  query.setAttribute("aria-label", query.placeholder);
  sort.setAttribute("aria-label", t("排序", "Sort"));
  sort.add(new Option(t("最近", "Recent"), "date"));
  sort.add(new Option(t("标题", "Title"), "title"));
  sort.add(new Option(t("收藏", "Starred"), "star"));
  const selected = new Set<string>(),
    rows = new Map<string, HTMLElement>(),
    checks = new Map<string, HTMLInputElement>();
  let token = 0,
    timer = 0;
  const report = (e: unknown) => {
    status.textContent = (e as Error).message;
  };
  const search = createCatalog(items);
  const more = button(t("更多结果", "More results"), () => show(false));
  const byId = new Map(items.map((item) => [item.id, item]));
  let results: Hit[] = items.map((info) => ({ info, score: 0 })),
    count = 0;
  function show(reset = true) {
    if (reset) {
      count = 0;
      rows.clear();
      checks.clear();
      list.replaceChildren();
    }
    const batch = document.createDocumentFragment();
    for (const { info, term, snippet } of results.slice(count, count + 50)) {
      const { item, main } = render(info);
      decorate(info, item, main);
      if (snippet && term) {
        const match = document.createElement("mark"),
          line = document.createElement("p");
        const i = snippet.toLowerCase().indexOf(term);
        match.textContent = snippet.slice(i, i + term.length);
        line.append(snippet.slice(0, i), match, snippet.slice(i + term.length));
        line.className = "session-meta";
        main.append(line);
        item.querySelector<HTMLButtonElement>("[data-session-action=open]")!.dataset.term = term;
      }
      batch.append(item);
      count++;
    }
    list.append(batch);
    more.hidden = count >= results.length;
    status.textContent = count + " / " + results.length + " · " + items.length;
  }
  async function filter(rebuild = false) {
    const at = ++token;
    const cancelled = () =>
      at !== token || !tools.contains(query) || !tools.closest("dialog")?.open;
    const hits = await search(query.value, cancelled, rebuild);
    if (cancelled()) return;
    results = sort.value === "star" ? hits.filter((h) => h.info.star) : hits;
    if (sort.value === "title") results.sort((a, b) => a.info.title.localeCompare(b.info.title));
    show();
  }
  query.maxLength = 1024;
  query.oninput = () => {
    token++;
    clearTimeout(timer);
    timer = window.setTimeout(() => void filter().catch(report), 150);
  };
  sort.onchange = () => void filter().catch(report);
  function batch(label: string, action: (items: RecordInfo[]) => Promise<void>) {
    return button(label, async () => {
      try {
        const choices = Array.from(selected, (id) => byId.get(id)!);
        if (!choices.length) throw Error(t("请选择记录", "Select records"));
        await action(choices);
      } catch (e) {
        report(e);
      }
    });
  }
  tools.prepend(query, sort);
  const actions = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = t("批量与校验", "Batch & verify");
  actions.append(
    summary,
    button(t("全选可见", "Select visible"), () => {
      for (const [id, check] of checks)
        if (!rows.get(id)?.hidden) {
          check.checked = true;
          selected.add(id);
        }
    }),
    button(t("取消选择", "Reset"), () => {
      for (const check of checks.values()) check.checked = false;
      selected.clear();
    }),
    batch(t("批量导出", "Export .cea ZIP"), async (rows) => {
      const { backup } = await import("./backup");
      downloadFile({
        filename: "selected.cebackup",
        mime: "application/zip",
        content: await backup(rows, false),
      });
    }),
    batch(
      t("备份所选（含历史及已存原件）", "Back up selection with history and saved originals"),
      async (rows) => {
        const { backup } = await import("./backup");
        downloadFile({
          filename: "history.cebackup",
          mime: "application/zip",
          content: await backup(rows),
        });
      },
    ),
    batch(t("按勾选顺序合并正文与附件", "Merge text and files in selection order"), async (records) => {
      const docs: Conversation[] = [];
      const files: Asset[] = [];
      const seen = new Set<string>();
      let size = 0;
      for (const row of records) {
        const loaded = await loadRecord(row);
        size += JSON.stringify(loaded.result.conversation.messages).length;
        if (size > LIMITS.maxJsonChars) throw Error("Merge limit");
        docs.push(loaded.result.conversation);
        for (const [i, file] of loaded.assets.entries()) {
          const key = JSON.stringify(row.versions.at(-1)!.assets[i]);
          if (seen.has(key)) continue;
          seen.add(key);
          files.push(file);
          if (
            files.length > 48 ||
            files.reduce((a, b) => a + b.bytes.length, 0) > LIMITS.maxAssetBytes
          )
            throw Error("Asset budget / 附件超过容量");
        }
      }
      await open(
        mergeDocuments(docs),
        records.map((r) => r.id),
        files,
      );
    }),
    button(t("重建检索索引", "Rebuild search index"), () => void filter(true).catch(report)),
    batch(t("核验所有版本", "Verify revisions"), async (records) => {
      let n = 0;
      for (const r of records)
        for (let i = 0; i < r.versions.length; i++) {
          await loadRecord(r, i);
          n++;
        }
      status.textContent = n + " OK";
    }),
  );
  tools.append(actions, status, more);
  if (navigator.storage?.estimate)
    void navigator.storage
      .estimate()
      .then(({ usage, quota }) => {
        if (!token && usage !== undefined && quota)
          status.textContent =
            (usage / 1048576).toFixed(1) + " / " + Math.floor(quota / 1048576) + " MiB";
      })
      .catch(() => {});
  function decorate(info: RecordInfo, row: HTMLElement, main: HTMLElement) {
    rows.set(info.id, row);
    const check = document.createElement("input");
    check.type = "checkbox";
    check.setAttribute("aria-label", t("选择", "Select ") + info.title);
    check.onchange = () => {
      if (check.checked) selected.add(info.id);
      else selected.delete(info.id);
    };
    check.checked = selected.has(info.id);
    checks.set(info.id, check);
    const details = document.createElement("details"),
      summary = document.createElement("summary");
    details.className = "work-options";
    summary.textContent = (info.star ? "★ " : "") + (info.tags || t("标题与标签", "Details"));
    const title = document.createElement("input"),
      tags = document.createElement("input"),
      star = document.createElement("input"),
      label = document.createElement("label");
    title.value = info.title;
    title.setAttribute("aria-label", t("标题", "Title"));
    tags.value = info.tags;
    tags.setAttribute("aria-label", t("标签", "Tags"));
    tags.placeholder = t("标签", "Tags");
    star.type = "checkbox";
    star.checked = info.star;
    label.append(star, t(" 收藏", "Star"));
    details.append(
      summary,
      title,
      tags,
      label,
      button(t("更新", "Update"), async () => {
        try {
          await editRecords([info.id], {
            tags: tags.value,
            title: title.value.trim() || info.title,
            star: star.checked,
          });
          await refresh();
        } catch (e) {
          report(e);
        }
      }),
    );
    if (info.related.length) {
      const related = document.createElement("p");
      related.textContent =
        t("关联", "Related · ") + info.related.map((id) => byId.get(id)?.title ?? "?").join(" · ");
      details.append(related);
    }
    main.append(details);
    row.prepend(check);
  }
  show();
}
export async function saveSplit(
  a: Conversation,
  b: Conversation,
  related?: string,
  files: Asset[] = [],
) {
  const items = await Promise.all([prepare(a, files), prepare(b, files)]);
  items.forEach((item, i) => {
    item.info.title += " · " + (i + 1);
    item.info.related = [items[1 - i].info.id, ...(related ? [related] : [])];
  });
  await commit(items);
}
