// Executed in the isolated world on explicit invocation only. No mutation.
export function readState() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return (
      !el.closest("[hidden],[aria-hidden=true],[inert],[contenteditable],form") &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      r.width > 1 &&
      r.height > 1 &&
      r.top >= 0 &&
      r.bottom <= innerHeight &&
      r.left >= 0 &&
      r.right <= innerWidth
    );
  };
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (
    range.startContainer !== range.endContainer ||
    range.startContainer.nodeType !== Node.TEXT_NODE ||
    !visible(range.startContainer.parentElement)
  )
    return;
  const text = selection.toString().trim();
  if (!text || text.length > 512) return;
  const candidates = Array.from(
    document.querySelectorAll(
      "input[type=range],input[type=number]:not([autocomplete]),[role=slider]:not(input),[role=switch]:not(input),input[type=checkbox],[role=tablist],[role=radiogroup],details,button[aria-expanded]",
    ),
  ).filter(visible);
  if (!candidates.length || candidates.length > 12) return;
  // Multi-control capture requires an explicit visible common group with the selected output.
  const group = range.startContainer.parentElement.closest("figure,[role=group],section");
  const controls = group ? candidates.filter((c) => group.contains(c)) : candidates;
  if (!controls.length || (!group && controls.length !== 1)) return;
  function readControl(el, index) {
    const role = el.getAttribute("role");
    const toggle = role === "switch" || el.type === "checkbox";
    const attr = (name) => el.getAttribute(name)?.trim() || undefined;
    const control = { id: "state", kind: toggle ? "switch" : "range", min: 0, max: 1, step: 1 };
    let at;
    if (role === "radiogroup") {
      const items = Array.from(el.querySelectorAll("input[type=radio],[role=radio]")).filter(
        visible,
      );
      if (items.length < 2 || items.length > 12) return;
      const marked = items.map((c) => c.checked || c.getAttribute("aria-checked") === "true");
      if (marked.filter(Boolean).length !== 1) return;
      control.labels = items.map(
        (c) => c.getAttribute("aria-label") || c.labels?.[0]?.innerText || c.innerText,
      );
      if (control.labels.some((s) => !s?.trim() || s.length > 128)) return;
      control.kind = "radio";
      control.max = items.length - 1;
      at = marked.indexOf(true);
    } else if (el.localName === "details" || el.hasAttribute("aria-expanded")) {
      control.kind = "switch";
      at = Number(el.localName === "details" ? el.open : attr("aria-expanded") === "true");
    } else if (role === "tablist") {
      const tabs = Array.from(el.querySelectorAll("[role=tab]")).filter(visible);
      if (
        tabs.length < 2 ||
        tabs.length > 12 ||
        tabs.some((t) => t.childElementCount) ||
        tabs.filter((t) => t.getAttribute("aria-selected") === "true").length !== 1
      )
        return;
      control.kind = "tabs";
      control.labels = tabs.map((t) => (t.textContent ?? "").trim().slice(0, 80));
      control.max = tabs.length - 1;
      at = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
    } else if (toggle) {
      if (el.type === "checkbox") at = Number(el.checked);
      else if (["true", "false"].includes(attr("aria-checked")))
        at = Number(attr("aria-checked") === "true");
    } else {
      control.min = Number(attr("min") ?? attr("aria-valuemin"));
      control.max = Number(attr("max") ?? attr("aria-valuemax"));
      if (el.type === "number") {
        if (!group) return;
        control.kind = "number";
      }
      control.step = Number(attr("step") ?? (el.localName === "input" ? 1 : NaN));
      at =
        el.type === "range" || el.type === "number"
          ? el.valueAsNumber
          : Number(attr("aria-valuenow"));
    }
    if (
      ![control.min, control.max, control.step, at].every(Number.isFinite) ||
      control.step <= 0 ||
      at < control.min ||
      at > control.max
    )
      return;
    if (controls.length > 1) control.id = "state" + (index + 1);
    return { control, at };
  }
  const rows = controls.map(readControl);
  if (rows.some((r) => !r)) return;
  const anchor = range.startContainer.parentElement.closest("a[href]");
  const href =
    anchor &&
    visible(anchor) &&
    /^https?:$/i.test(anchor.protocol) &&
    !anchor.username &&
    !anchor.password &&
    !anchor.search &&
    !anchor.hash
      ? anchor.href
      : undefined;
  return {
    control: rows.length === 1 ? rows[0].control : rows.map((r) => r.control),
    at: rows.length === 1 ? rows[0].at : rows.map((r) => r.at),
    text,
    href,
  };
}
export function record(previous, state, documentId) {
  if (!state || !documentId)
    throw Error(
      "Select one visible text node near supported controls / 请选择单段可见输出并确认控件完整",
    );
  const { control, at, text } = state;
  const key = JSON.stringify([documentId, control, state.href]);
  if (previous && previous.key !== key) throw Error("Clear first / 请先清除记录");
  const samples = previous?.samples ?? [];
  const same = samples.find((s) => JSON.stringify(s.at) === JSON.stringify(at));
  if (same && same.text !== text) throw Error("Conflicting state / 同一输入的输出冲突");
  if (!same) samples.push({ at, text });
  if (samples.length > 64) throw Error("64 samples maximum");
  const model = {
    version: 1,
    evidence: "Manual selection / 手动选择",
    loss: "Discrete states only / 仅记录的状态，未验证等价性",
    controls: Array.isArray(control)
      ? control.map((c, i) => ({ ...c, initial: samples[0].at[i], value: at[i] }))
      : [{ ...control, initial: samples[0].at, value: at }],
    outputs: [],
    samples,
  };
  const markdown =
    samples.length < 2
      ? ""
      : "~~~ce-interaction\n" +
        JSON.stringify(model).replaceAll("~", "\\u007e") +
        "\n~~~" +
        (state.href ? "\n\n[Source](<" + state.href + ">)" : "");
  return { key, samples, markdown };
}
