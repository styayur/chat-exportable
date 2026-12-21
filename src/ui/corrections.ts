import { metricLine, parseQuantity } from "../core/numeric";
import { sanitizeHref } from "../core/sanitize";

export function corrections(
  input: HTMLTextAreaElement,
  panel: HTMLElement,
  trigger: HTMLButtonElement,
  zh: () => boolean,
  commit: (text: string, start: number, end: number) => void,
) {
  const close = () => {
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    panel.replaceChildren();
  };
  input.addEventListener("input", close);
  trigger.onclick = () => {
    if (!panel.hidden) {
      close();
      return;
    }
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const value = input.value;
    const start = value.lastIndexOf("\n", input.selectionStart - 1) + 1;
    const next = value.indexOf("\n", input.selectionStart);
    const end = next < 0 ? value.length : next;
    const line = value.slice(start, end);
    const metric = metricLine(line);
    const citation = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(line);
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const select = document.createElement("select");
    select.setAttribute("aria-label", zh() ? "修订当前行" : "Revise current line");
    const labels = zh()
      ? ["段落或标题", "指标", "引用", "插入参数"]
      : ["Paragraph or heading", "Metric", "Citation", "Insert parameter"];
    for (const [i, label] of labels.entries()) select.add(new Option(label, String(i)));
    const fields = document.createElement("div");
    const save = document.createElement("button");
    save.type = "button";
    save.className = "raw-tab";
    save.textContent = zh() ? "应用" : "Apply";
    const error = document.createElement("span");
    error.setAttribute("role", "alert");
    panel.append(select, fields, save, error);
    function show() {
      fields.replaceChildren();
      error.textContent = "";
      const kind = select.selectedIndex;
      const names = [
        zh() ? ["标题级别 0–6", "内容"] : ["Level 0–6", "Text"],
        zh() ? ["指标名称", "数值及单位"] : ["Label", "Value and unit"],
        zh() ? ["来源", "网址"] : ["Source", "URL"],
        zh()
          ? ["变量", "下限", "上限", "步长", "初值", "单位（可选）"]
          : ["Variable", "Min", "Max", "Step", "Initial", "Unit (optional)"],
      ][kind];
      const defaults = [
        [String(heading?.[1].length ?? 0), heading?.[2] ?? line],
        [metric?.label ?? line, metric?.quantity.raw ?? ""],
        [citation?.[1] ?? line, citation?.[2] ?? ""],
        [],
      ][kind];
      const controls = names.map((name, i) => {
        const field = document.createElement("input");
        field.setAttribute("aria-label", name);
        field.placeholder = name;
        field.value = defaults[i] ?? "";
        fields.append(field);
        return field;
      });
      save.onclick = () => {
        if (input.value !== value) {
          close();
          return;
        }
        const [a, b, c, d, e, f] = controls.map((field) => field.value.trim());
        let replacement: string | undefined;
        if (kind === 0 && /^[0-6]$/.test(a) && b)
          replacement = (+a ? "#".repeat(+a) + " " : "") + b;
        if (kind === 1 && a && parseQuantity(b)) replacement = a + "： " + b;
        if (kind === 2 && a && !/[[\]]/.test(a) && /^https?:/i.test(b) && sanitizeHref(b))
          replacement = "[" + a + "](" + b.replaceAll("(", "%28").replaceAll(")", "%29") + ")";
        if (
          kind === 3 &&
          /^[A-Za-z]\w{0,23}$/.test(a) &&
          !(a in Object.prototype) &&
          [b, c, d, e].every((n) => n && Number.isFinite(Number(n))) &&
          +b < +c &&
          +d > 0 &&
          +b <= +e &&
          +e <= +c &&
          /^[a-zA-Zµμ°℃%一-龥²³/]{0,12}$/.test(f)
        )
          replacement = ["range", a, b, c, d, e, f].join(" ").trimEnd() + "\n\n";
        if (!replacement) {
          error.textContent = zh() ? "请检查填写内容" : "Check the fields";
          return;
        }
        close();
        commit(replacement, start, kind === 3 ? start : end);
      };
    }
    select.selectedIndex = metric ? 1 : citation ? 2 : 0;
    select.onchange = show;
    show();
    select.focus();
  };
  return close;
}
