import {
  regionSource,
  rememberRegion,
  reconstruct,
  tiers,
  recoveryLog,
  type Options,
} from "../core/reconstruction";
import { inlineToPlainText, computeStats } from "../core/ir";
import { DiagnosticsCollector } from "../core/diagnostics";
import { normalizeMessages } from "../core/normalize";
import { reconcile } from "../core/identity";
import { attachEvidence, originalEvidence } from "../core/evidence";
import type { Block, Conversation } from "../core/types";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  return n;
}
function button(text: string, fn: () => void) {
  const b = node("button", text);
  b.type = "button";
  b.className = "button button--quiet button--small";
  b.onclick = fn;
  return b;
}
function inspect(doc: Conversation) {
  const rows: { message: number; index: number; length: number; text: string; current: boolean }[] =
    [];
  let budget = 250000;
  for (const [message, m] of doc.messages.entries())
    for (let index = 0; index < m.blocks.length; index++) {
      const b = m.blocks[index];
      if (budget < 0 || rows.length >= 64) return rows;
      if (b.type === "semantic" && b.rule.startsWith("adaptive-") && b.source.length <= 8192) {
        rows.push({ message, index, length: 1, text: b.source, current: true });
        continue;
      }
      if (
        b.type !== "paragraph" ||
        !b.children.every((c) => c.type === "text" || c.type === "break" || c.type === "strong")
      )
        continue;
      const run = b.children[0]?.type === "strong" ? tiers(m.blocks, index) : [];
      if (!run.length && b.children.some((c) => c.type === "strong")) continue;
      const text = run.length ? run.join("\n") : inlineToPlainText(b.children);
      budget -= text.length;
      if (!/[\n\\[]/.test(text) || !reconstruct(text, { limit: 0 }).findings.length) continue;
      rows.push({ message, index, length: run.length || 1, text, current: false });
      if (run.length) index += run.length - 1;
    }
  return rows;
}

const running=new WeakMap<HTMLElement,Worker>();
export function review(
  host: HTMLElement,
  doc: Conversation,
  zh: boolean,
  apply: (next: Conversation) => void,
  locate: (message: number, index: number) => void,
  undo?: () => void,
) {
  const t = (cn: string, en: string) => (zh ? cn : en);
  running.get(host)?.terminate();
  running.delete(host);
  const rows = inspect(doc),
    log = recoveryLog(doc);
  host.replaceChildren();
  host.hidden = !rows.length && !undo && !log.length;
  if (host.hidden) return;
  const title = node("h3", t("段落恢复", "Paragraph recovery"));
  title.className = "info-subtitle";
  host.append(title);
  if (undo) host.append(button(t("撤销恢复", "Undo recovery"), undo));
  if (log.length) {
    const advanced = node("details");
    const detail = node("pre", JSON.stringify(log, null, 2));
    detail.tabIndex = 0;
    advanced.append(node("summary", t("调度记录", "Scheduling log")), detail);
    host.append(advanced);
  }
  if (!rows.length) return;
  const picker = node("select");
  picker.id = "region-picker";
  picker.setAttribute("aria-label", t("异常段落", "Affected paragraph"));
  for (const r of rows)
    picker.append(
      node(
        "option",
        t("消息", "Message") +
          " " +
          (r.message + 1) +
          " · " +
          t("段落", "Paragraph") +
          " " +
          (r.index + 1),
      ),
    );
  const panel = node("div");
  host.append(picker, panel);
  function show() {
    const row = rows[picker.selectedIndex];
    const cancel=()=>{
      running.get(host)?.terminate();
      running.delete(host);
      panel.replaceChildren(node("p",t("已取消，原文未变","Cancelled. Original preserved.")),button(t("重新计算","Retry"),show));
    };
    cancel();
    if(typeof Worker==="undefined")return display(reconstruct(row.text));
    try{
      const worker=new Worker(new URL("./proposal.worker.ts",import.meta.url),{type:"module"});
      running.set(host,worker);
      panel.replaceChildren(button(t("取消计算","Cancel analysis"),cancel));
      const finish=(data?:ReturnType<typeof reconstruct>)=>{
        if(running.get(host)!==worker)return;
        worker.terminate();
        running.delete(host);
        display(data??reconstruct(row.text));
      };
      worker.onmessage=event=>finish(event.data);
      worker.onerror=()=>finish();
      worker.postMessage(row.text);
    }catch{display(reconstruct(row.text))}
  }
  function display(r:ReturnType<typeof reconstruct>){
    const row=rows[picker.selectedIndex];
    const actions = node("div");
    actions.className = "info-actions";
    const original = node("pre", row.text);
    original.tabIndex = 0;
    const choices = node("select");
    choices.setAttribute("aria-label", t("候选布局", "Layout proposal"));
    for (const c of r.candidates)
      choices.append(node("option", c.algorithm + " · " + Math.round(c.confidence * 100) + "%"));
    const preview = node("pre");
    preview.tabIndex = 0;
    const diff = node("p");
    diff.setAttribute("aria-live", "polite");
    const update = () => {
      const candidate = r.candidates[choices.selectedIndex];
      diff.textContent = candidate
        ? [
            t("原文行", "Source lines") + " " + row.text.split("\n").length,
            t("候选行", "Proposed rows") + " " + candidate.shape.rows.length,
            t("列", "Columns") + " " + candidate.shape.columns,
            t("显式连接", "Explicit links") + " " + candidate.shape.edges.length,
            !candidate.algorithm.startsWith("tiers-") &&
            candidate === r.selected &&
            r.truth.layout === "VERIFIED"
              ? t("仅核对分隔、缩进或箭头", "Only delimiters, indentation or arrows checked")
              : t("推断，需核对", "Inferred, check against source"),
          ].join(" · ")
        : t("未恢复", "Unresolved");
      preview.textContent =
        candidate?.shape.rows.map((line) => line.join(" │ ")).join("\n") ??
        t("缺少证据，保留原文", "Insufficient evidence. Original preserved.");
    };
    choices.onchange = () => {
      verify.checked = false;
      update();
    };
    update();
    const verify = node("input");
    verify.type = "checkbox";
    const label = node("label");
    label.append(verify, t(" 已核对三处双向连接", " I verified three bidirectional connectors"));
    const detail = node("p", r.findings.map((f) => f.type + " · " + f.evidence).join("\n"));
    const status = node("p");
    status.setAttribute("role", "status");
    const imported = doc.source.format === "conversation-json";
    status.textContent = imported
      ? t("导入记录，源声明未经核实", "Imported record, source claims unverified")
      : t(
          "默认候选 · 解析文本 / 布局 / 行为",
          "Default proposal · parsed text / layout / behavior",
        ) +
        " · " +
        Object.values(r.truth).join(" / ");
    const before = doc.messages[row.message].blocks.slice(row.index, row.index + row.length);
    const snapshot = row.current ? regionSource(before[0]) : before;
    function change(raw: boolean) {
      try {
        const selected = r.candidates[choices.selectedIndex];
        const tier = selected?.algorithm.startsWith("tiers-");
        const opts: Options = tier
          ? {
              columns: selected.shape.columns,
              ...(verify.checked ? { connectors: ["↕", "↕", "↕"] } : {}),
            }
          : {};
        const chosen = raw ? undefined : reconstruct(row.text, opts).selected;
        if (!raw && (!chosen || selected.algorithm !== chosen.algorithm)) {
          status.textContent = t(
            "候选未通过约束检查，已保留原文",
            "Candidate rejected. Original preserved.",
          );
          return;
        }
        if (!snapshot) throw Error();
        const next = chosen?.block;
        if (next) rememberRegion(next, snapshot);
        if (next && snapshot.length > 1) {
          let i = 0;
          const restore = (b: Block): Block => {
            if (b.type === "paragraph") return snapshot[i++];
            if (b.type === "semantic") b.blocks = b.blocks.map(restore);
            return b;
          };
          restore(next);
          if (i !== snapshot.length) throw Error();
        }
        const m = doc.messages[row.message],
          blocks = m.blocks.slice();
        blocks.splice(row.index, row.length, ...(next ? [next] : snapshot));
        const diagnostics = new DiagnosticsCollector();
        const normalized = normalizeMessages(
          doc.messages.map((msg, i) => (i === row.message ? { ...m, blocks } : msg)),
          diagnostics,
        );
        const messages = doc.messages.slice();
        messages[row.message] = { ...m, blocks: normalized[row.message].blocks };
        diagnostics.merge(doc.diagnostics);
        diagnostics.info("adaptive-edited", "Manual review / 已人工复核");
        const changed = {
          ...doc,
          messages,
          stats: computeStats(messages),
          diagnostics: diagnostics.list(),
        };
        reconcile(doc, changed);
        attachEvidence(changed, originalEvidence(doc));
        apply(changed);
      } catch {
        status.textContent = t("超出限制，未更改", "Unable to apply. Original preserved.");
      }
    }
    actions.append(button(t("定位", "Locate"), () => locate(row.message, row.index)));
    if (row.current && !imported && snapshot)
      actions.append(button(t("使用原文", "Use original"), () => change(true)));
    if (r.candidates.length && !imported && snapshot)
      actions.append(button(t("重新恢复", "Reconstruct"), () => change(false)));
    panel.replaceChildren(
      detail,
      status,
      node("strong", t("原文", "Original")),
      original,
      node("strong", t("候选", "Proposal")),
    );
    if (r.candidates.length) panel.append(choices);
    panel.append(diff, preview);
    if (!snapshot && !imported)
      panel.append(node("p", t("没有可还原的原始段落", "Original blocks unavailable")));
    if (r.candidates.some((c) => c.algorithm.startsWith("tiers-"))) panel.append(label);
    panel.append(actions);
  }
  picker.onchange = show;
  show();
}
