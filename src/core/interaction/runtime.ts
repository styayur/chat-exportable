// Standalone, also compiled into the offline reader. Keep this module import-free.
export type Expr = number | string | [string, ...Expr[]];
export interface Control {
  id: string;
  kind: "range" | "number" | "switch" | "checkbox" | "radio" | "tabs" | "multi";
  min: number | null;
  max: number | null;
  step: number | "any" | "unknown";
  label?: string;
  initial: number;
  value: number;
  labels?: string[];
  unit?: string;
}
export interface Question extends Control {
  prompt: string;
  kind: "radio" | "multi" | "tabs" | "checkbox";
  labels: string[];
  required: boolean;
  panels?: string[];
  answer?: { value: number; feedback: string; origin: "user" };
}
export interface Component {
  version: 2;
  kind: "quiz" | "form" | "radioGroup" | "multiChoice" | "tabs" | "accordion" | "stepper";
  evidence: string;
  loss: string;
  controls: Question[];
  outputs: [];
  submitted: boolean;
  submit?: string;
  view?: never;
  samples?: never;
}
export type Model = NumericModel | Component;
export interface NumericModel {
  version: 1;
  evidence: string;
  loss: string;
  controls: Control[];
  hypothesis?: true;
  outputs: { id: string; expr: Expr; unit?: string; label?: string; decimals?: number }[];
  view?: { kind: "cell" | "rect" | "curve" | "bars" | "stacked"; keys: string[] };
  samples?: { at: number | number[]; text: string }[];
}
function validateComponent(m: Component) {
  shape(m, "version kind evidence loss controls outputs submit submitted");
  check(
    ["quiz", "form", "radioGroup", "multiChoice", "tabs", "accordion", "stepper"].includes(m.kind),
  );
  label(m.evidence);
  label(m.loss);
  list(m.controls, 24);
  list(m.outputs, 0);
  check(m.controls.length && typeof m.submitted === "boolean");
  if (m.submit !== undefined) label(m.submit);
  const ids = new Set<string>();
  for (const c of m.controls) {
    shape(c, "id kind min max step initial value labels prompt required panels answer");
    check(
      typeof c.id === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(c.id) &&
        !(c.id in Object.prototype) &&
        !ids.has(c.id),
    );
    ids.add(c.id);
    label(c.prompt);
    list(c.labels, 12);
    c.labels.forEach(label);
    check(
      ["radio", "multi", "tabs", "checkbox"].includes(c.kind) && typeof c.required === "boolean",
    );
    check(c.labels.length > 0 && (c.kind !== "checkbox" || c.labels.length === 1));
    check(
      c.min === (c.kind === "radio" ? -1 : 0) &&
        c.step === 1 &&
        c.max ===
          (c.kind === "multi"
            ? 2 ** c.labels.length - 1
            : c.kind === "checkbox"
              ? 1
              : c.labels.length - 1),
    );
    valid(c, c.initial);
    valid(c, c.value);
    if (c.panels !== undefined) {
      list(c.panels, 12);
      check(c.panels.length === c.labels.length && ["tabs", "checkbox"].includes(c.kind));
      c.panels.forEach(label);
    }
    if (c.answer !== undefined) {
      shape(c.answer, "value feedback origin");
      check(
        c.answer.origin === "user" &&
          (c.kind === "radio" || c.kind === "multi") &&
          c.answer.value >= 0,
      );
      valid(c, c.answer.value);
      label(c.answer.feedback);
    }
  }
  check(!m.submitted || (m.submit && complete(m)));
  return () => new Map(m.controls.map((c) => [c.id, c.value]));
}
function complete(m: Component) {
  return m.controls.every(
    (c) => !c.required || (c.kind === "radio" ? c.value >= 0 : c.value !== 0),
  );
}
export type ComponentEvent =
  { type: "choose"; id: string; value: number } | { type: "reset" } | { type: "submit" };
export function transition(m: Component, event: ComponentEvent) {
  validateComponent(m);
  switch (event.type) {
    case "choose": {
      const c = m.controls.find((c) => c.id === event.id);
      check(c);
      valid(c, event.value);
      c.value = event.value;
      m.submitted = false;
      break;
    }
    case "submit":
      check(m.submit && complete(m));
      m.submitted = true;
      break;
    case "reset":
      for (const c of m.controls) c.value = c.initial;
      m.submitted = false;
      break;
    default:
      check(false);
  }
}
function selected(c: Question, i: number) {
  return c.kind === "multi"
    ? !!(c.value & (1 << i))
    : c.kind === "checkbox"
      ? !!c.value
      : c.value === i;
}
function resultText(m: Component, zh: boolean) {
  if (!m.submitted) return "";
  const scored = m.controls.filter((c) => c.answer);
  const label = zh ? "已在本地记录" : "Recorded locally";
  if (!scored.length) return label;
  return (
    label +
    " · " +
    (zh ? "用户答案评分 " : "User key ") +
    scored.filter((c) => c.value === c.answer?.value).length +
    "/" +
    scored.length +
    "\n" +
    scored
      .map(
        (c) => c.prompt + " · " + (c.value === c.answer?.value ? "✓ " : "✗ ") + c.answer?.feedback,
      )
      .join("\n")
  );
}
export function componentText(m: Component) {
  return m.controls
    .map((c) =>
      [
        c.prompt,
        ...c.labels.map(
          (s, i) =>
            (selected(c, i) ? "[x] " : "[ ] ") + s + (c.panels?.[i] ? " — " + c.panels[i] : ""),
        ),
      ].join("\n"),
    )
    .join("\n\n");
}
function mountComponent(root: HTMLElement, m: Component, live: boolean, zh: boolean) {
  const doc = root.ownerDocument;
  root.className = "ce-interaction ce-component";
  root.replaceChildren();
  const status = doc.createElement("div");
  status.setAttribute("role", "status");
  const update: Array<() => void> = [];
  const refresh = () => {
    for (const fn of update) fn();
    status.textContent = resultText(m, zh);
  };
  for (const c of m.controls) {
    const group = doc.createElement("fieldset"),
      legend = doc.createElement("legend");
    legend.textContent = c.prompt + (c.required ? " *" : "");
    group.append(legend);
    const name = "ce-choice-" + ++groupSequence;
    c.labels.forEach((s, i) => {
      const row = doc.createElement(live ? "label" : "div");
      if (live) {
        const input = doc.createElement("input");
        input.type = c.kind === "multi" || c.kind === "checkbox" ? "checkbox" : "radio";
        input.name = name;
        if (c.kind === "radio") input.required = c.required;
        input.addEventListener("change", () => {
          transition(m, {
            type: "choose",
            id: c.id,
            value:
              c.kind === "multi"
                ? c.value ^ (1 << i)
                : c.kind === "checkbox"
                  ? Number(input.checked)
                  : i,
          });
          refresh();
        });
        update.push(() => {
          input.checked = selected(c, i);
        });
        row.append(input, s);
      } else row.textContent = (selected(c, i) ? "☑ " : "☐ ") + s;
      group.append(row);
    });
    if (c.panels) {
      const panel = doc.createElement("div");
      update.push(() => {
        panel.textContent =
          c.kind === "checkbox" && !c.value
            ? ""
            : (c.panels?.[c.kind === "checkbox" ? 0 : c.value] ?? "");
      });
      group.append(panel);
    }
    root.append(group);
  }
  if (live) {
    const actions = doc.createElement("div");
    const action = (text: string, fn: () => void) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.addEventListener("click", fn);
      actions.append(button);
    };
    if (m.submit)
      action(m.submit + (zh ? "（仅本地）" : " (local only)"), () => {
        if (!complete(m)) {
          status.textContent = zh ? "请完成带 * 的必答题" : "Complete all required (*) questions";
          return;
        }
        transition(m, { type: "submit" });
        refresh();
      });
    action(zh ? "重置" : "Reset", () => {
      transition(m, { type: "reset" });
      refresh();
    });
    root.append(actions);
  }
  const note = doc.createElement("small");
  const missing = m.controls.some((c) => !c.answer && ["radio", "multi"].includes(c.kind));
  note.textContent = [
    !live ? (zh ? "静态快照" : "Static snapshot") : "",
    missing ? (zh ? "无答案的题目无法评分" : "Scoring unavailable without a key") : "",
    m.controls.some((c) => c.answer) ? (zh ? "答案由用户补充" : "User-supplied answers") : "",
    m.loss.includes(" / ") ? m.loss.split(" / ")[zh ? 0 : 1] : m.loss,
  ]
    .filter(Boolean)
    .join(" · ");
  root.append(status, note);
  refresh();
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid interaction / 交互描述无效");
}
function finite(n: number) {
  if (!Number.isFinite(n) || Math.abs(n) > 1e100)
    throw Error("Undefined or out of range / 计算未定义或超限");
  return n;
}
function operation(name:string): (...args:number[])=>number {
  switch(name) {
    case "+":return (a,b)=>a+b;
    case "-":return (a,b)=>a-b;
    case "*":return (a,b)=>a*b;
    case "/":return (a,b)=>a/b;
    case "^":return Math.pow;
    case "min":return (a,b)=>Math.min(a,b);
    case "max":return (a,b)=>Math.max(a,b);
    case "<":return (a,b)=>Number(a<b);
    case "eq":return (a,b)=>Number(a===b);
    case "sin":return Math.sin;
    case "cos":return Math.cos;
    case "abs":return Math.abs;
    case "sqrt":return Math.sqrt;
    case "log":return Math.log;
    case "exp":return Math.exp;
    case "if":return (a,b,c)=>a?b:c;
    default:throw Error("Unknown operation / 未知运算");
  }
}
export function grade(m: Model) {
  if (m.version === 2) return m.controls.every((c) => c.panels) ? "I3" : "I1";
  if (m.hypothesis) return "I1";
  return m.samples ? "I2" : m.outputs.length ? "I3" : "I1";
}
function shape(item: object, keys: string) {
  check(
    item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      Object.keys(item).every((k) => keys.split(" ").includes(k)),
  );
}
function label(s: string) {
  check(typeof s === "string" && s.trim() && s.length <= 2048);
}
function list(a: unknown, max: number) {
  check(Array.isArray(a) && a.length <= max);
}
function valid(c: Control, x: number) {
  const steps = typeof c.step !== "number" ? 0 : (x - (c.min ?? c.initial)) / c.step;
  check(
    Number.isFinite(x) &&
      Math.abs(x) <= 1e12 &&
      (c.min === null || x >= c.min) &&
      (c.max === null || x <= c.max) &&
      Math.abs(steps - Math.round(steps)) < 1e-7,
  );
}
// Resolve references once. An output may refer to later declarations.
function unit(value: unknown) {
  if (value !== undefined)
    check(typeof value === "string" && /^[a-zA-Zµμ°℃%一-龥²³/]{1,12}$/.test(value));
}
export function compile(m: Model) {
  if (m.version === 2) return validateComponent(m);
  shape(m, "version evidence loss controls outputs view samples hypothesis");
  if (m.hypothesis !== undefined)
    check(
      m.hypothesis === true &&
        Array.isArray(m.outputs) &&
        m.outputs.length >= 2 &&
        !m.samples &&
        !m.view,
    );
  check(m.version === 1);
  label(m.evidence);
  label(m.loss);
  list(m.controls, 12);
  list(m.outputs, 24);
  check(m.controls.length);
  const ids = new Set<string>();
  function claim(id: string) {
    check(
      typeof id === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(id) &&
        !(id in Object.prototype) &&
        !ids.has(id),
    );
    ids.add(id);
  }
  for (const c of m.controls) {
    shape(c, "id kind min max step initial value labels unit label");
    unit(c.unit);
    if (c.label !== undefined)
      check(typeof c.label === "string" && c.label.trim() && c.label.length <= 128);
    claim(c.id);
    check(["range", "number", "checkbox", "switch", "radio", "tabs", "multi"].includes(c.kind));
    check(
      [c.min, c.max].every((v) =>
        v === null ? c.kind === "number" : Number.isFinite(v) && Math.abs(v) <= 1e12,
      ) &&
        (c.step === "unknown"
          ? c.kind === "range"
          : c.step === "any"
            ? ["range", "number"].includes(c.kind)
            : Number.isFinite(c.step) && c.step > 0 && c.step <= 1e12) &&
        (c.min === null ||
          c.max === null ||
          (c.min < c.max && (typeof c.step !== "number" || (c.max - c.min) / c.step <= 1e7))),
    );
    valid(c, c.initial);
    valid(c, c.value);
    if (["tabs", "multi", "radio"].includes(c.kind)) {
      list(c.labels, 12);
      check(c.labels && c.labels.length >= 2);
      c.labels.forEach(label);
      check(
        c.min === 0 &&
          c.step === 1 &&
          c.max === (c.kind === "multi" ? 2 ** c.labels.length : c.labels.length) - 1,
      );
    } else {
      check(c.labels === undefined);
      if (c.kind === "switch" || c.kind === "checkbox")
        check(c.min === 0 && c.step === 1 && c.max === 1);
    }
  }
  if (m.samples !== undefined) {
    list(m.samples, 64);
    check(m.samples.length >= 2 && !m.outputs.length && !m.view);
    const seen = new Set<string>();
    for (const s of m.samples) {
      shape(s, "at text");
      const tuple = Array.isArray(s.at) ? s.at : [s.at];
      check(tuple.length === m.controls.length);
      for (const [i, v] of tuple.entries()) valid(m.controls[i], v);
      const key = tuple.join(",");
      check(!seen.has(key));
      seen.add(key);
      label(s.text);
    }
  }
  const pending = new Map<string, Expr>();
  for (const o of m.outputs) {
    shape(o, "id expr unit label decimals");
    if (o.decimals !== undefined)
      check(Number.isInteger(o.decimals) && o.decimals >= 0 && o.decimals <= 8);
    if (o.label !== undefined)
      check(typeof o.label === "string" && o.label.trim() && o.label.length <= 80);
    unit(o.unit);
    claim(o.id);
    pending.set(o.id, o.expr);
  }
  if (m.view !== undefined) {
    const v = m.view;
    shape(v, "kind keys");
    list(v.keys, 16);
    check(
      ["rect", "curve", "cell", "bars", "stacked"].includes(v.kind) &&
        v.keys.length &&
        v.keys.every((k) => ids.has(k)),
    );
    if (v.kind === "cell") check(v.keys.length === 3);
    if (v.kind === "rect" || v.kind === "curve") check(v.keys.length === 2);
    if (v.kind === "curve")
      check(
        m.controls.some(
          (c) =>
            c.id === v.keys[0] &&
            c.min !== null &&
            c.max !== null &&
            ["range", "number"].includes(c.kind),
        ),
      );
  }
  let budget = 512;
  type Read = (values: Map<string, number>) => number;
  const order = new Map<string, Read>(),
    visiting = new Set<string>();
  function resolve(id: string) {
    check(ids.has(id));
    if (!pending.has(id) || order.has(id)) return;
    if (visiting.has(id)) throw Error("Cyclic dependency / 循环依赖");
    visiting.add(id);
    const expression = pending.get(id);
    check(expression !== undefined);
    order.set(id, parse(expression, 0));
    visiting.delete(id);
  }
  function parse(x: Expr, depth: number): Read {
    check(--budget >= 0 && depth <= 18);
    if (typeof x === "number") {
      finite(x);
      return () => x;
    }
    if (typeof x === "string") {
      resolve(x);
      return (values) => finite(values.get(x) ?? NaN);
    }
    check(Array.isArray(x));
    const op = x[0],
      fn = operation(op);
    check(x.length === fn.length + 1);
    const args = x.slice(1).map((y) => parse(y, depth + 1));
    if (op === "if") return (values) => (args[0](values) ? args[1](values) : args[2](values));
    return (values) => finite(fn(...args.map((f) => f(values))));
  }
  for (const id of pending.keys()) resolve(id);
  return (override?: [string, number]) => {
    const values = new Map(
      m.controls.map((c) => {
        valid(c, c.value);
        return [c.id, c.value];
      }),
    );
    if (override) values.set(...override);
    for (const [id, read] of order) values.set(id, read(values));
    return values;
  };
}
export function validateModel(raw: unknown) {
  const model = raw as Model;
  compile(model);
  return model;
}
function describe(m: Model, values: Map<string, number>) {
  const parts = [...values].map(([id, v]) => {
    const c = m.controls.find((c) => c.id === id);
    const name =
      c?.kind === "multi" ? c.labels?.filter((_, i) => v & (1 << i)).join(", ") : c?.labels?.[v];
    return (
      id +
      " = " +
      (name || Number(v.toPrecision(9))) +
      (c?.unit ?? m.outputs.find((o) => o.id === id)?.unit ?? "")
    );
  });
  if (m.samples)
    parts.push(
      m.samples.find((s) =>
        Array.isArray(s.at)
          ? s.at.every((v, i) => v === m.controls[i].value)
          : s.at === m.controls[0].value,
      )?.text ?? "Unsampled / 未采样",
    );
  return parts.join(" · ");
}
export function snapshot(m: Model) {
  if (m.version === 2)
    return [componentText(m), resultText(m, false), m.loss].filter(Boolean).join("\n");
  try {
    return (
      grade(m) +
      (m.hypothesis ? " · 推测试算 / Hypothesis" : "") +
      " · " +
      describe(m, compile(m)())
    );
  } catch (e) {
    return String(e);
  }
}

function graph(
  doc: Document,
  m: Model,
  read: ReturnType<typeof compile>,
  values: Map<string, number>,
) {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 320 160");
  svg.setAttribute("aria-hidden", "true");
  function path(points: number[][], fill = false) {
    const p = doc.createElementNS(svg.namespaceURI, "polyline");
    p.setAttribute("points", points.map(([x, y]) => finite(x) + "," + finite(y)).join(" "));
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("fill", fill ? "currentColor" : "none");
    p.setAttribute("fill-opacity", "0.15");
    p.setAttribute("stroke-width", "1.6");
    svg.append(p);
  }
  check(m.view);
  const { kind, keys } = m.view;
  const nums = keys.map((k) => finite(values.get(k) ?? NaN));
  if (kind === "curve") {
    const control = m.controls.find((c) => c.id === keys[0]);
    check(control);
    const c = control;
    check(c.min !== null && c.max !== null);
    const low = c.min,
      high = c.max;
    // Subdivide only curved intervals. Leave unresolved jumps and undefined regions open.
    const samples: [number, number][] = [];
    function sample(t: number) {
      try {
        return read([c.id, low + (high - low) * t]).get(keys[1]) ?? NaN;
      } catch {
        return NaN;
      }
    }
    function interval(a: number, b: number, left: number, right: number, depth: number) {
      const mid = (a + b) / 2,
        center = sample(mid);
      const valid = [left, center, right].every(Number.isFinite);
      const error = Math.abs(center - (left + right) / 2);
      const tolerance = 0.01 * Math.max(1e-9, Math.abs(left), Math.abs(right), Math.abs(center));
      if (!valid || error > tolerance) {
        if (depth < 3 && [left, center, right].some(Number.isFinite)) {
          interval(a, mid, left, center, depth + 1);
          interval(mid, b, center, right, depth + 1);
          return;
        }
        if (!valid || error > 10 * tolerance) samples.push([mid, NaN]);
      }
      samples.push([b, right]);
    }
    samples.push([0, sample(0)]);
    for (let i = 1; i <= 24; i++)
      interval((i - 1) / 24, i / 24, samples[samples.length - 1][1], sample(i / 24), 0);
    const ys = samples.map((point) => point[1]).filter(Number.isFinite);
    const min = Math.min(...ys, nums[1]),
      span = Math.max(...ys, nums[1]) - min || 1;
    const y = (v: number) => 145 - (130 * (v - min)) / span;
    let segment: number[][] = [];
    for (const [t, n] of samples) {
      if (Number.isFinite(n)) segment.push([10 + 300 * t, y(n)]);
      else {
        if (segment.length > 1) path(segment);
        segment = [];
      }
    }
    if (segment.length > 1) path(segment);
    const x = 10 + (300 * (c.value - low)) / (high - low);
    path([
      [x, 150],
      [x, y(nums[1])],
      [x, 10],
    ]);
  } else {
    check(nums.every((v) => v >= 0));
    const scale = 110 / (Math.max(...nums) || 1);
    if (kind === "cell" || kind === "rect") {
      const [a, b, c = 0] = nums.map((n) => n * scale);
      const face = (dx: number, dy: number) =>
        [
          [0, 0],
          [a, 0],
          [a, -b],
          [0, -b],
          [0, 0],
        ].map(([x, y]) => [160 + x - a / 2 + dx - c * 0.22, 80 + y + b / 2 + dy + c * 0.15]);
      const front = face(0, 0),
        back = face(c * 0.44, -c * 0.3);
      path(front, true);
      if (c) {
        path(back, true);
        for (let i = 0; i < 4; i++) path([front[i], back[i]]);
      }
    } else {
      const stacked = kind === "stacked",
        width = 288 / (stacked ? 1 : nums.length);
      let bottom = 145;
      nums.forEach((v, i) => {
        const left = 18 + (stacked ? 0 : i * width),
          right = left + width - 5;
        const top =
          bottom - (stacked ? (130 * v) / (nums.reduce((s, n) => s + n, 0) || 1) : v * scale);
        path(
          [
            [left, bottom],
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
          ],
          true,
        );
        if (stacked) bottom = top;
      });
    }
  }
  return svg;
}

let groupSequence = 0;
export function mount(root: HTMLElement, m: Model, live: boolean, zh: boolean) {
  const read = compile(m),
    doc = root.ownerDocument;
  const make = <T extends keyof HTMLElementTagNameMap>(tag: T) => doc.createElement(tag);
  root.replaceChildren();
  if (m.version === 2) return mountComponent(root, m, live, zh);
  root.className = "ce-interaction";
  const caption = make("small"),
    status = make("div"),
    plot = make("div");
  caption.textContent =
    grade(m) +
    " · " +
    (m.hypothesis
      ? zh
        ? "推测试算 · 原公式未提供"
        : "Hypothesis · original formula unavailable"
      : m.samples
        ? zh
          ? "采样回放"
          : "Replay"
        : m.outputs.length
          ? zh
            ? "公式重建"
            : "Reconstructed"
          : zh
            ? "仅状态"
            : "State only");
  root.append(caption);
  if (m.hypothesis) {
    caption.className = "ce-hypothesis";
    const details = make("details"),
      summary = make("summary"),
      formula = make("div");
    summary.textContent = zh ? "查看推测依据" : "Inspect hypothesis";
    formula.textContent = m.evidence;
    formula.style.whiteSpace = "pre-wrap";
    details.append(summary, formula);
    root.append(details);
  }
  status.setAttribute("aria-live", "polite");
  function update() {
    plot.replaceChildren();
    try {
      if (root.querySelector('[aria-invalid="true"]')) throw Error("Invalid input / 输入无效");
      const values = read();
      status.textContent = describe(m, values);
      if (live && m.version === 1 && m.hypothesis) status.className = "ce-audible";
      if (m.outputs.length) {
        const valuesBox = make("div");
        valuesBox.className = "ce-results";
        for (const o of m.outputs) {
          const item = make("div"),
            value = make("strong");
          const result = Number(values.get(o.id)?.toPrecision(9));
          const display =
            o.decimals === undefined
              ? String(result)
              : result.toLocaleString("en-US", {
                  minimumFractionDigits: o.decimals,
                  maximumFractionDigits: Math.max(o.decimals, Math.abs(result) < 1 ? 6 : 3),
                });
          value.textContent = display + (o.unit ? " " + o.unit : "");
          item.append(o.label ?? o.id, value);
          valuesBox.append(item);
        }
        plot.append(valuesBox);
      }
      if (m.view) {
        const legend = make("small");
        legend.textContent = m.view.kind + " · " + m.view.keys.join(" / ");
        plot.append(graph(doc, m, read, values), legend);
      }
    } catch (e) {
      status.className = "";
      status.textContent = String(e);
    }
  }
  if (live) {
    for (const c of m.controls) {
      const row = make("div");
      const numeric = c.kind === "number" || c.kind === "range";
      if (numeric) row.className = "ce-parameter";
      row.append((c.label ?? c.id) + " ");
      const readout = make("strong");
      function showValue() {
        readout.textContent = String(Number(c.value.toPrecision(9))) + (c.unit ? " " + c.unit : "");
      }
      if (numeric) {
        showValue();
        if (c.kind === "range" || c.unit) row.append(readout);
        if (c.step === "unknown") {
          const warning = make("small");
          warning.textContent = zh
            ? "步长未知 · 本地连续调整"
            : "Unknown step · continuous local adjustment";
          row.append(warning);
        }
      }
      const group = "ce-choice-" + ++groupSequence;
      const choices = c.labels ?? [c.id];
      for (const [i, name] of choices.entries()) {
        const label = make("label"),
          input = make("input");
        const toggle = ["multi", "checkbox", "switch"].includes(c.kind);
        input.type = toggle ? "checkbox" : c.labels ? "radio" : c.kind;
        if (input.type === "radio") input.name = group;
        if (c.kind === "switch") input.setAttribute("role", "switch");
        if (c.kind === "tabs") label.className = "ce-tab";
        input.setAttribute("aria-label", c.labels ? c.id + " " + name : (c.label ?? c.id));
        if (c.min !== null) input.min = String(c.min);
        else input.defaultValue = String(c.initial);
        if (c.max !== null) input.max = String(c.max);
        input.step = c.step === "unknown" ? "any" : String(c.step);
        input.value = String(c.value);
        input.checked =
          c.kind === "multi" ? !!(c.value & (1 << i)) : toggle ? !!c.value : c.value === i;
        input.addEventListener("input", () => {
          const x =
            c.kind === "multi"
              ? c.value ^ (1 << i)
              : toggle
                ? Number(input.checked)
                : c.labels
                  ? i
                  : input.valueAsNumber;
          try {
            valid(c, x);
          } catch {
            input.setAttribute("aria-invalid", "true");
            status.className = "";
            status.textContent = "Invalid input / 输入无效";
            plot.replaceChildren();
            return;
          }
          input.removeAttribute("aria-invalid");
          c.value = x;
          showValue();
          if (input.type === "radio")
            for (const other of row.querySelectorAll("input")) other.checked = other === input;
          update();
        });
        label.append(input);
        if (c.labels) label.append(name);
        row.append(label);
      }
      root.append(row);
    }
    const reset = make("button");
    reset.type = "button";
    reset.textContent = zh ? "重置" : "Reset";
    reset.addEventListener("click", () => {
      for (const c of m.controls) c.value = c.initial;
      mount(root, m, true, zh);
      root.querySelector("button")?.focus();
    });
    root.append(reset);
  }
  root.append(status, plot);
  const note = make("small");
  note.textContent =
    (m.hypothesis
      ? zh
        ? "试算仅与采集初值吻合。可在编辑组件中修订公式。"
        : "Only the captured point matches. Edit the formula in Edit components."
      : m.loss) +
    (!live && m.controls.some((c) => c.step === "unknown") ? " · 步长未知 / Unknown step" : "");
  root.append(note);
  update();
}
