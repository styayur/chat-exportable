// Executed in the isolated world on explicit invocation only. No mutation.
export function readState() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return (
      !el.closest("[hidden],[aria-hidden=true],[inert],[contenteditable],form") &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      r.width > 1 &&
      r.height > 1 &&
      r.bottom > 0 &&
      r.top < innerHeight &&
      r.right > 0 &&
      r.left < innerWidth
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
      "input[type=range],[role=slider]:not(input),[role=switch]:not(input),input[type=checkbox],[role=tablist]",
    ),
  ).filter(visible);
  if (candidates.length !== 1) return;
  const el = candidates[0];
  const role = el.getAttribute("role");
  const toggle = role === "switch" || el.type === "checkbox";
  const attr = (name) => el.getAttribute(name)?.trim() || undefined;
  const control = { id: "state", kind: toggle ? "switch" : "range", min: 0, max: 1, step: 1 };
  let at;
  if (role === "tablist") {
    const tabs = Array.from(el.querySelectorAll("[role=tab]")).filter(visible);
    if (
      tabs.length < 2 ||
      tabs.length > 12 ||
      tabs.some((t) => t.childElementCount) ||
      tabs.filter((t) => t.getAttribute("aria-selected") === "true").length !== 1
    )
      return;
    control.kind = "tabs";
    control.labels = tabs.map((t) => t.innerText.trim().slice(0, 80));
    control.max = tabs.length - 1;
    at = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
  } else if (toggle) {
    if (el.type === "checkbox") at = Number(el.checked);
    else if (["true", "false"].includes(attr("aria-checked")))
      at = Number(attr("aria-checked") === "true");
  } else {
    control.min = Number(attr("min") ?? attr("aria-valuemin"));
    control.max = Number(attr("max") ?? attr("aria-valuemax"));
    control.step = Number(attr("step"));
    at = el.type === "range" ? el.valueAsNumber : Number(attr("aria-valuenow"));
  }
  if (
    ![control.min, control.max, control.step, at].every(Number.isFinite) ||
    control.step <= 0 ||
    at < control.min ||
    at > control.max
  )
    return;
  return { control, at, text };
}
export function record(previous, state, documentId) {
  if (!state || !documentId)
    throw Error(
      "Select one visible text node near one supported control / 请选择单段可见输出并确认控件完整",
    );
  const { control, at, text } = state;
  const key = JSON.stringify([documentId, control]);
  if (previous && previous.key !== key) throw Error("Clear first / 请先清除记录");
  const samples = previous?.samples ?? [];
  const same = samples.find((s) => s.at === at);
  if (same && same.text !== text) throw Error("Conflicting state / 同一输入的输出冲突");
  if (!same) samples.push({ at, text });
  if (samples.length > 64) throw Error("64 samples maximum");
  const model = {
    version: 1,
    evidence: "Manual selection / 手动选择",
    loss: "Discrete states only / 仅记录的状态，未验证等价性",
    controls: [{ ...control, initial: samples[0].at, value: at }],
    outputs: [],
    samples,
  };
  const markdown =
    samples.length < 2
      ? ""
      : "~~~ce-interaction\n" + JSON.stringify(model).replaceAll("~", "\\u007e") + "\n~~~";
  return { key, samples, markdown };
}
