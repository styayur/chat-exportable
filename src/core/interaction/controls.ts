import type { DiagnosticsCollector } from "../diagnostics";
import { type Component, type Question, validateModel } from "./runtime";
import { group } from "../recovery";
import { InputLimitError } from "../limits";

const options = "input[type=radio],input[type=checkbox],[role=radio],[role=checkbox]";
const boundary = "fieldset,[role=radiogroup],[role=group],[data-question]";
const hidden =
  "[hidden],[aria-hidden=true],[inert],script,style,template,svg,textarea,select,iframe,object,embed";
function visible(el: Element) {
  if (el.closest(hidden)) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const s = (node as HTMLElement).style;
    if (s?.display === "none" || s?.visibility === "hidden") return false;
  }
  return true;
}
function text(el: Element | null | undefined) {
  if (!el || !visible(el)) return "";
  const tree = el.ownerDocument.createTreeWalker(el, 4);
  const parts: string[] = [];
  let size = 0;
  for (let n = tree.nextNode(); n; n = tree.nextNode()) {
    if (!n.parentElement || !visible(n.parentElement)) continue;
    size += n.nodeValue?.length ?? 0;
    if (size > 2048) return "";
    parts.push(n.nodeValue ?? "");
  }
  return parts.join("").replace(/\s+/g, " ").trim();
}
function name(el: Element, scope: Element) {
  const id = el.getAttribute("aria-labelledby");
  const ref = id ? el.ownerDocument.getElementById(id) : null;
  return (
    (ref && scope.contains(ref) ? text(ref) : "") || el.getAttribute("aria-label")?.trim() || ""
  );
}
function component(el: Element, m: Component, issues: DiagnosticsCollector) {
  validateModel(m);
  issues.info("component-recovered", "控件与可见状态 / Controls and visible state");
  issues.warn("component-partial", m.loss);
  return {
    ...group("snapshot", [], "controls", el.localName),
    interaction: m,
    level: "partial" as const,
  };
}
function model(kind: Component["kind"], controls: Question[], evidence: string): Component {
  return {
    version: 2,
    kind,
    evidence,
    controls,
    outputs: [],
    submitted: false,
    loss: "本地操作，原站逻辑未知 / Local controls, original behavior unknown",
  };
}
export function recoverControls(el: Element, issues: DiagnosticsCollector, consumed: Set<Element>) {
  if (!visible(el)) return;
  const incomplete = () => {
    issues.warn("component-incomplete", "控件证据不足，保留可见文本 / Incomplete control evidence");
    return undefined;
  };
  const tabs = el.matches("[role=tablist]");
  const disclosure = el.matches("button[aria-expanded][aria-controls]");
  const form = el.matches("form,[role=form],[data-quiz]");
  if (tabs || disclosure) {
    const items = tabs ? Array.from(el.querySelectorAll("[role=tab]")).filter(visible) : [el];
    if (!items.length || items.length > 12) return incomplete();
    const panels = items.map((item) =>
      el.ownerDocument.getElementById(item.getAttribute("aria-controls") || ""),
    );
    const labels = items.map((item) => text(item) || name(item, el));
    if (!labels.every(Boolean)) return incomplete();
    if (
      items.some((item) => item.matches(":disabled,[aria-disabled=true]")) ||
      (new Set(panels).size < panels.length && panels.every(Boolean))
    )
      return incomplete();
    const chosen = items.map(
      (item) => item.getAttribute(tabs ? "aria-selected" : "aria-expanded") === "true",
    );
    if (tabs && chosen.filter(Boolean).length !== 1) return incomplete();
    const at = tabs ? chosen.indexOf(true) : Number(chosen[0]);
    const bodies = panels.map((panel) =>
      panel &&
      panel.parentElement === el.parentElement &&
      !panel.querySelector("input,button,table,svg,pre,math,a,img")
        ? text(panel)
        : "",
    );
    const prompt = name(el, el) || (tabs ? "Tabs / 标签页" : "Details / 详情");
    if (prompt.length > 2048 || labels.some((s) => s.length > 2048)) return incomplete();
    const c: Question = {
      id: "q1",
      kind: tabs ? "tabs" : "checkbox",
      prompt,
      labels,
      required: false,
      min: 0,
      max: tabs ? items.length - 1 : 1,
      step: 1,
      initial: at,
      value: at,
    };
    const m = model(tabs ? "tabs" : "accordion", [c], "ARIA");
    if (bodies.every(Boolean)) {
      c.panels = bodies;
      for (const panel of panels) if (panel) consumed.add(panel);
    } else {
      m.loss = "仅保留可见状态，缺少面板 / State only, panels unavailable";
      if (disclosure) return incomplete();
    }
    return component(el, m, issues);
  }
  const fields = Array.from(el.querySelectorAll(options)).filter(
    (f) => !consumed.has(f) && visible(f),
  );
  if (!fields.length) return;
  if (fields.length > 288) throw new InputLimitError("interaction-limit", "Too many choices");
  if (
    !form &&
    !el.matches(boundary) &&
    !fields.some((f) => f.matches("input[type=radio],[role=radio]"))
  )
    return;
  const groups = new Map<Element, Map<string, Element[]>>();
  const ignore = new Set<Element>();
  const ranges = new Set<string>();
  for (const f of fields) {
    if (f.matches(":disabled,[aria-disabled=true],[aria-checked=mixed]")) return incomplete();
    const owner = f.closest(boundary);
    const container = owner && el.contains(owner) ? owner : el;
    const radio = f.matches("input[type=radio],[role=radio]");
    const fieldName = f.getAttribute("name") || "";
    if (
      radio &&
      !fieldName &&
      !f.matches("[role=radio]") &&
      !container.matches("[role=radiogroup]")
    )
      return incomplete();
    const key = radio ? "r" + fieldName : "m";
    const bucket = groups.get(container) ?? new Map<string, Element[]>();
    if (!bucket.has(key) && radio && fieldName) {
      if (ranges.has(fieldName)) return incomplete();
      ranges.add(fieldName);
    }
    bucket.set(key, [...(bucket.get(key) ?? []), f]);
    groups.set(container, bucket);
  }
  const controls: Question[] = [];
  for (const [owner, bucket] of groups)
    for (const [key, items] of bucket) {
      if (items.length > 12 || controls.length >= 24) return incomplete();
      const radio = key.startsWith("r");
      const legend = owner.querySelector(
        ":scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > p,:scope > [data-prompt]",
      );
      const prompt =
        name(owner, el) || text(legend) || (radio ? "单选 / Choose one" : "多选 / Choose any");
      if (legend && text(legend) === prompt) ignore.add(legend);
      const labels: string[] = [];
      let at = radio ? -1 : 0;
      for (const [i, f] of items.entries()) {
        const wrapper =
          f.closest("label") ?? (f.localName === "input" ? (f as HTMLInputElement).labels?.[0] : f);
        const label = wrapper && el.contains(wrapper) ? text(wrapper) : "";
        const value = label || name(f, el);
        if (!value || value.length > 2048 || prompt.length > 2048) return incomplete();
        labels.push(value);
        if (label && wrapper) ignore.add(wrapper);
        ignore.add(f);
        if (f.hasAttribute("checked") || f.getAttribute("aria-checked") === "true") {
          if (radio && at !== -1) return incomplete();
          at = radio ? i : at | (1 << i);
        }
      }
      // Native required checkboxes require that specific box, not one arbitrary choice.
      if (!radio && items.length > 1 && items.some((f) => f.hasAttribute("required")))
        return incomplete();
      controls.push({
        kind: radio ? "radio" : "multi",
        id: "q" + (controls.length + 1),
        labels,
        prompt,
        min: radio ? -1 : 0,
        max: radio ? items.length - 1 : 2 ** items.length - 1,
        step: 1,
        initial: at,
        value: at,
        required:
          items.some((f) => f.matches("[required],[aria-required=true]")) ||
          owner.getAttribute("aria-required") === "true",
      });
    }
  const m = model(
    form
      ? el.hasAttribute("data-quiz") || controls.length > 1
        ? "quiz"
        : "form"
      : controls[0].kind === "radio"
        ? "radioGroup"
        : "multiChoice",
    controls,
    "HTML / ARIA",
  );
  const submit = el.querySelector("button[type=submit],form button:not([type]),input[type=submit]");
  if (submit && visible(submit) && !submit.matches(":disabled,[aria-disabled=true]")) {
    m.submit = text(submit) || name(submit, el) || "提交 / Submit";
    if (m.submit.length > 2048) return incomplete();
  }
  for (const node of ignore) consumed.add(node);
  return component(el, m, issues);
}
