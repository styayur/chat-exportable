import { declarationFor } from "../core/interaction/recover";
import type { Conversation, Block } from "../core/types";
import { nodeEntries, identity } from "../core/identity";
import { applyTransaction, type Operation } from "../core/transaction";
import { arrows, spaces, type Layout } from "../core/layout";
import { blocksToPlainText } from "../core/ir";

export function editComponents(
  host: HTMLElement,
  doc: Conversation,
  zh: boolean,
  commit: (next: Conversation) => void,
  focus?: string,
) {
  host.replaceChildren();
  const entries = nodeEntries(doc);
  const rows = entries.filter((e) => {
    const n = e.node;
    if (!("type" in n)) return false;
    if (n.type === "semantic")
      return (
        e.kind.startsWith("semantic:") &&
        (n.layout ||
          n.interaction?.version === 2 ||
          n.source === "numeric-group" ||
          n.source === "user-binding" ||
          (n.rule === "control-attributes@1" && ["range", "number", "slider"].includes(n.source)))
      );
    if (n.type !== "text") return false;
    for (let p = e.parent; p; p = p.parent)
      if ("type" in p.node && p.node.type === "semantic" && p.node.layout) return true;
    return false;
  });
  host.hidden = !rows.length;
  if (!rows.length) return;
  const picker = document.createElement("select"),
    fields = document.createElement("div");
  picker.setAttribute("aria-label", zh ? "选择组件" : "Choose component");
  for (const e of rows) {
    const n = e.node;
    if (!("type" in n)) continue;
    const title =
      n.type === "semantic"
        ? (n.layout?.kind ??
            (n.interaction?.version === 2 ? "Quiz" : zh ? "参数绑定" : "Bindings")) +
          " · " +
          blocksToPlainText([n]).replace(/\s+/g, " ").slice(0, 36)
        : n.type === "text"
          ? n.value.slice(0, 48)
          : "";
    picker.add(new Option(e.id + " · " + title, e.id));
  }
  if (focus && rows.some((e) => e.id === focus)) picker.value = focus;
  const err = document.createElement("div");
  err.setAttribute("role", "alert");
  host.append(picker, fields, err);
  function show() {
    const entry = rows[picker.selectedIndex];
    const n = entry.node;
    fields.replaceChildren();
    err.textContent = "";
    if (!("type" in n)) return;
    const source = document.createElement("small");
    source.textContent =
      (zh ? "来源节点 " : "Source nodes ") +
      (entry.sources.join(", ") || "—") +
      (n.type === "semantic" ? " · " + n.source + " · " + n.rule : "");
    fields.append(source);
    function field(title: string, value: string, choices?: readonly string[]) {
      const label = document.createElement("label");
      const control = choices ? document.createElement("select") : document.createElement("input");
      if (control instanceof HTMLSelectElement)
        for (const item of choices ?? []) control.add(new Option(item, item));
      control.value = value;
      label.append(title, control);
      fields.append(label);
      return control;
    }
    function button(title: string, operation: () => Operation, id = entry.id) {
      const b = document.createElement("button");
      b.className = "raw-tab";
      b.type = "button";
      b.textContent = title;
      b.onclick = () => {
        try {
          const change = applyTransaction(doc, {
            ...operation(),
            id,
            revision: identity(doc).revision,
            origin: "user",
          });
          commit(change.after);
        } catch {
          err.textContent = zh
            ? "请检查输入，已保留上一次有效修改。"
            : "Check your input. Previous revision retained.";
        }
      };
      fields.append(b);
    }
    const save = zh ? "应用" : "Apply";
    if (n.type === "text") {
      const value = field(zh ? "文字" : "Text", n.value);
      button(save, () => ({ type: "updateText", text: value.value }));
      return;
    }
    if (n.type !== "semantic") return;
    if (n.layout) {
      const l = n.layout;
      const kind = l.arrow
        ? undefined
        : field(
            zh ? "布局" : "Layout",
            l.kind,
            spaces.filter((s) => s !== "connector"),
          );
      const arrow = l.arrow ? field(zh ? "连接方向" : "Arrow", l.arrow, arrows) : undefined;
      const axis =
        l.kind === "flow" ? field(zh ? "排列" : "Direction", l.axis, ["column", "row"]) : undefined;
      const columns = field(zh ? "列数" : "Columns", String(l.columns));
      const span = field(zh ? "跨度" : "Span", String(l.span));
      const label = field(zh ? "标题" : "Title", l.label ?? "");
      const note = field(zh ? "备注" : "Note", l.note ?? "");
      button(save, () => {
        const next = structuredClone(l);
        if (kind) next.kind = kind.value as Layout["kind"];
        if (arrow) next.arrow = arrow.value as Layout["arrow"];
        next.axis =
          axis?.value === "row" || ["row", "branch", "grid"].includes(next.kind) ? "row" : "column";
        next.columns = Number(columns.value);
        next.span = Number(span.value);
        next.label = label.value;
        next.note = note.value;
        return { type: "updateLayout", layout: next };
      });
    }
    if (!n.layout && n.interaction?.version !== 2) {
      const label = document.createElement("label"),
        area = document.createElement("textarea"),
        help = document.createElement("small");
      label.textContent = n.interaction?.hypothesis
        ? zh
          ? "修复参数绑定 · 当前为推测"
          : "Repair bindings · hypothesis"
        : zh
          ? "修复参数绑定"
          : "Repair bindings";
      label.className = "ce-binding";
      area.rows = 7;
      area.maxLength = 2048;
      area.spellcheck = false;
      area.value = n.interaction
        ? n.rule === "control-attributes@1" && n.source !== "user-binding"
          ? n.interaction.controls.map(declarationFor).join("\n")
          : n.interaction.evidence
        : "";
      help.textContent = zh
        ? "每行填写类型、变量、最小值、最大值、步长、初值和可选单位。数字框无界用 *，unknown 表示原步长未知，可改为已知步长。另起一行填写公式，如 total=x*y [kg]，可用 check total=12 核对初值。应用后以用户公式重建。"
        : "One control per line, e.g. number x 1 10 1 3 kg. Use * for open number bounds. Replace unknown with the verified step if available. Add equations such as total=x*4 [kg] and check total=12 on separate lines. Saved as a user reconstruction.";
      label.append(area);
      fields.append(label, help);
      button(zh ? "应用绑定" : "Apply bindings", () => ({
        type: "repairBinding",
        declaration: area.value,
      }));
    }
    if (n.interaction?.version === 2) {
      const m = n.interaction;
      const operations = m.controls.map((c, i) => {
        const prompt = field(zh ? "题目或标签" : "Prompt", c.prompt);
        const required = field(zh ? "必答" : "Required", String(c.required), ["true", "false"]);
        const options = c.labels.map((s, j) => field(String(j + 1), s));
        const answers = c.labels.map((s, j) => {
          if (c.kind !== "multi" && c.kind !== "radio") return undefined;
          const label = document.createElement("label");
          const choice = document.createElement("input");
          choice.type = c.kind === "radio" ? "radio" : "checkbox";
          choice.name = "ce-key-" + i;
          choice.checked =
            !!c.answer &&
            (c.kind === "multi" ? !!(c.answer.value & (1 << j)) : c.answer.value === j);
          label.append(choice, (zh ? "设为答案 · " : "Answer · ") + s);
          fields.append(label);
          return choice;
        });
        const feedback =
          c.kind === "radio" || c.kind === "multi"
            ? field(
                zh ? "解析（评分时必填）" : "Explanation (required for grading)",
                c.answer?.feedback ?? "",
              )
            : undefined;
        return (copy: typeof m) => {
          const q = copy.controls[i];
          q.prompt = prompt.value;
          q.required = required.value === "true";
          q.labels = options.map((o) => o.value);
          const checked = answers.map((a) => !!a?.checked);
          delete q.answer;
          if (checked.includes(true) && feedback) {
            const value =
              c.kind === "multi"
                ? checked.reduce((v, x, k) => v | (Number(x) << k), 0)
                : checked.indexOf(true);
            q.answer = { origin: "user", value, feedback: feedback.value };
            copy.submit ??= zh ? "核对答案" : "Check answers";
          }
        };
      });
      button(save, () => {
        const component = structuredClone(m);
        for (const op of operations) op(component);
        return { type: "updateComponent", component };
      });
    }
    const parent = entry.parent?.node;
    if (!parent || !("blocks" in parent)) return;
    const at = parent.blocks.indexOf(n);
    const parentId = entries.find((e) => e.node === parent)?.id;
    if (at < 0 || !parentId) return;
    if (at > 0) button(zh ? "上移" : "Move up", () => ({ type: "moveNode", index: at - 1 }));
    if (at + 1 < parent.blocks.length)
      button(zh ? "下移" : "Move down", () => ({ type: "moveNode", index: at + 1 }));
    const insert = (block: Block): Operation => ({
      type: "insertNode",
      message: parentId,
      index: at + 1,
      block,
    });
    button(zh ? "复制" : "Duplicate", () => insert(n), parentId);
    if (n.layout && !n.layout.arrow) {
      const layout = n.layout;
      button(
        zh ? "插入连接" : "Insert arrow",
        () =>
          insert({
            ...n,
            blocks: [],
            layout: {
              ...layout,
              segments: undefined,
              tone: undefined,
              spread: undefined,
              kind: "connector",
              arrow: "↓",
              label: "",
              note: "",
            },
            source: "user",
          }),
        parentId,
      );
    }
    if (parent.blocks.length > 1) button(zh ? "删除" : "Delete", () => ({ type: "deleteNode" }));
  }
  picker.onchange = show;
  show();
}
