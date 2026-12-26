import { productProposal } from "./products";
import { inlineToPlainText } from "../ir";
import type { Block, SemanticBlock } from "../types";
import type { DiagnosticsCollector } from "../diagnostics";
import {
  compile,
  grade,
  validateModel,
  type NumericModel,
  type Model,
  type Control,
  type Expr,
} from "./runtime";

function expression(source: string): Expr {
  const tokens =
    source.match(/[A-Za-z][A-Za-z0-9_]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s]/g) ?? [];
  if (!tokens.length || tokens.length > 160) throw Error("formula length");
  let i = 0;
  function accept(t: string) {
    if (tokens[i] !== t) return false;
    i++;
    return true;
  }
  function close() {
    if (!accept(")")) throw Error("missing )");
  }
  function read(min: number): Expr {
    const t = tokens[i++];
    let left: Expr;
    if (t === "(") {
      left = read(0);
      close();
    } else if (t === "-") left = ["-", 0, read(4)];
    else if (/^[A-Za-z]/.test(t ?? "")) {
      if (accept("(")) {
        const args = [read(0)];
        while (accept(",")) args.push(read(0));
        close();
        left = [t, ...args];
      } else left = t;
    } else if (t && /^[.\d]/.test(t)) left = Number(t);
    else throw Error("operand");
    while (i < tokens.length) {
      const op = tokens[i],
        precedence =
          op === "<"
            ? 1
            : ["-", "+"].includes(op)
              ? 2
              : ["*", "/"].includes(op)
                ? 3
                : op === "^"
                  ? 4
                  : -1;
      if (precedence < min) break;
      i++;
      left = [op, left, read(precedence + (op === "^" ? 0 : 1))];
    }
    return left;
  }
  const result = read(0);
  if (i !== tokens.length) throw Error("unknown token");
  return result;
}

const num = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?";
function lines(text: string) {
  return text
    .replace(/\\(?:begin|end)\{aligned\}/g, "")
    .replace(/\\\\\\? */g, "\n")
    .replace(/,\s*\\qquad/g, "\n")
    .replace(/\\pi\b|π/g, "pi")
    .replace(/\\leq?|≤/g, "<=")
    .replace(/\\(?:times|cdot)/g, "*")
    .replace(
      /\\sqrt\[3\]\{([A-Za-z0-9_*]+)\}/g,
      (_, s: string) => "(" + s.replace(/_0(?=[A-Za-z])/g, "_0*") + ")^(1/3)",
    )
    .replace(/([A-Za-z])_0\b/g, "$10")
    .replace(/\}(?=[A-Za-z])/g, "}*")
    .replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"))
    .replace(/&=/g, "=")
    .split(/[\n;]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
const bounds = new RegExp("^(" + num + ")\\s*<=\\s*([A-Za-z]\\w*)\\s*<=\\s*(" + num + ")$");
const assignment = /^([A-Za-z]\w*)(?:\(([A-Za-z]\w*)\))?\s*=\s*(.+)$/;
const declaration = new RegExp(
  "^(range|number)\\s+(\\w+)\\s+(" +
    num +
    "|\\*)\\s+(" +
    num +
    "|\\*)\\s+(" +
    num +
    "|any|unknown)\\s+(" +
    num +
    ")(?:\\s+([^\\s]{1,12}))?$",
);
export function formulas(text: string): NumericModel {
  if (text.length > 2048) throw Error("formula length");
  const m: Model = {
    version: 1,
    evidence: text,
    loss: "Reconstruction only / 根据显式公式重建，未验证原始行为",
    controls: [],
    outputs: [],
  };
  const rows = lines(text),
    checks: [string, number][] = [],
    params = new Set<string>();
  for (const line of rows) {
    const d = declaration.exec(line);
    if (d)
      m.controls.push({
        kind: d[1] as Control["kind"],
        id: d[2],
        min: d[3] === "*" ? null : +d[3],
        max: d[4] === "*" ? null : +d[4],
        step: d[5] === "any" || d[5] === "unknown" ? d[5] : +d[5],
        ...(d[7] ? { unit: d[7] } : {}),
        initial: +d[6],
        value: +d[6],
      });
  }
  const aliases = new Map<string, string>();
  const alias = /^alias\s+([A-Za-z]\w*)\s*=\s*([A-Za-z]\w*)(?:\s+(\S+))?$/;
  const defined = new Set([
    ...m.controls.map((c) => c.id),
    ...rows.map((r) => assignment.exec(r)?.[1]),
  ]);
  for (const line of rows) {
    const match = alias.exec(line);
    if (!match) continue;
    const c = m.controls.find((c) => c.id === match[2]);
    if (
      !c ||
      (match[3] && match[3] !== c.unit) ||
      defined.has(match[1]) ||
      aliases.has(match[1]) ||
      match[1] in Object.prototype
    )
      throw Error("ambiguous alias or unit");
    aliases.set(match[1], c.id);
  }
  function resolve(expr: Expr): Expr {
    if (Array.isArray(expr)) return [expr[0], ...expr.slice(1).map(resolve)];
    if (typeof expr !== "string") return expr;
    if (aliases.has(expr)) return aliases.get(expr) as string;
    if (expr === "pi" && !defined.has(expr)) return Math.PI;
    return expr;
  }
  for (const line of rows) {
    if (declaration.test(line) || alias.test(line)) continue;
    const range = bounds.exec(line);
    if (range) {
      const c = m.controls.find((c) => c.id === (aliases.get(range[2]) ?? range[2]));
      if (!c || c.min !== +range[1] || c.max !== +range[3])
        throw Error("incomplete or inconsistent range");
      continue;
    }
    const view = /^(cell|curve|rect|bars|stacked)\s+([\w ]+)$/.exec(line);
    if (view && !m.view) {
      m.view = { kind: view[1] as NonNullable<Model["view"]>["kind"], keys: view[2].split(/\s+/) };
      continue;
    }
    const test = /^check\s+(\w+)\s*=\s*(.+)$/.exec(line);
    if (test) {
      checks.push([test[1], Number(test[2])]);
      continue;
    }
    const suffix = /\s+\[([^\s\]]{1,12})\]$/.exec(line);
    const a = assignment.exec(suffix ? line.slice(0, suffix.index) : line);
    if (!a) throw Error("unsupported formula");
    if (a[2]) params.add(aliases.get(a[2]) ?? a[2]);
    m.outputs.push({
      id: a[1],
      expr: resolve(expression(a[3])),
      ...(suffix ? { unit: suffix[1] } : {}),
    });
  }
  if (!m.outputs.length || [...params].some((p) => !m.controls.some((c) => c.id === p)))
    throw Error("missing parameter");
  if (
    !m.controls.every((c) =>
      m.outputs.some((o) => JSON.stringify(o.expr).includes(JSON.stringify(c.id))),
    )
  )
    throw Error("unbound control");
  const run = compile(m),
    state = run();
  for (const [id, n] of checks)
    if (
      !Number.isFinite(n) ||
      !state.has(id) ||
      Math.abs((state.get(id) ?? Infinity) - n) > 1e-7 * Math.max(1, Math.abs(n))
    )
      throw Error("output mismatch");
  return m;
}

export function declarationFor(c: Control) {
  return [c.kind, c.id, c.min ?? "*", c.max ?? "*", c.step, c.initial, c.unit]
    .filter((v) => v !== undefined)
    .join(" ");
}
export function widget(m: Model, source: string): SemanticBlock {
  return {
    type: "semantic",
    kind: "snapshot",
    level: grade(m) === "I3" ? "reconstructed" : "partial",
    rule: "interaction@1",
    source,
    blocks: [],
    interaction: m,
  };
}
// Scope numeric declarations to one visual component. Never join across
// nested cards, separate groups, headings or a second independent model.
function bindGroup(blocks: Block[], diagnostics: DiagnosticsCollector, trial: boolean) {
  const nodes: SemanticBlock[] = [];
  const rows: string[] = [];
  const equations = new Set<Block>();
  let conflict = false;
  function collect(items: Block[]) {
    for (const b of items) {
      if (b.type === "semantic") {
        if (b.layout) {
          if (["card", "group"].includes(b.layout.kind)) continue;
          collect(b.blocks);
        } else if (
          b.rule === "control-attributes@1" &&
          ["number", "range", "slider"].includes(b.source)
        ) {
          if (!b.interaction) conflict = true;
          else nodes.push(b);
        } else if (b.interaction) conflict = true;
      } else if (b.type === "heading" && nodes.length) conflict = true;
      else if (b.type === "paragraph" || b.type === "math") {
        const text = b.type === "math" ? b.tex : inlineToPlainText(b.children).trim();
        if (nodes.length && /^(?:check\s|alias\s|[A-Za-z]\w*\s*=)/.test(text)) {
          rows.push(text);
          equations.add(b);
        }
      }
    }
  }
  collect(blocks);
  if (conflict || !nodes.length || nodes.length > 12) return;
  const controls = nodes.flatMap((b) => b.interaction?.controls ?? []);
  const declarations = controls.map(declarationFor).join("\n");
  let m: NumericModel = {
    version: 1,
    controls,
    outputs: [],
    evidence: declarations,
    loss: "仅状态，原始计算缺失。可在编辑组件中补充公式 / State only. Add formulas in Edit components.",
  };
  try {
    validateModel(m);
  } catch {
    diagnostics.warn("interaction-conflict", "控件名不唯一，未合并 / Ambiguous controls");
    return;
  }
  if (rows.length) {
    try {
      if (
        nodes.some(
          (b, i) =>
            !["variable", "aria-label", "label"].some((key) =>
              b.interaction?.evidence.startsWith(key + " = " + controls[i].id + " · "),
            ),
        )
      )
        throw Error("Missing variable");
      const bound = formulas(declarations + "\n" + rows.join("\n"));
      if (bound.controls.length !== controls.length) throw Error("Unexpected declaration");
      bound.controls = controls;
      compile(bound)();
      m = bound;
      diagnostics.info("interaction-recovered", "I3 · 根据组内显式公式重建 / Scoped equations");
    } catch {
      diagnostics.warn(
        "interaction-rejected",
        "变量、公式或校验值不一致，未绑定 / Inconsistent or incomplete equations",
      );
    }
  }
  if (!rows.length && trial) {
    const guess = productProposal(blocks, controls);
    if (guess) {
      try {
        const proposal = formulas([declarations, ...guess.proposal].join("\n"));
        proposal.controls = controls;
        proposal.hypothesis = true;
        proposal.outputs.forEach((o, i) => {
          o.label = guess.labels[i];
          o.decimals = guess.precision[i];
        });
        proposal.loss =
          "按当前读数推测乘积，仅初值吻合。可编辑绑定 / Product hypothesis, only the initial values match.";
        compile(proposal)();
        m = proposal;
        diagnostics.warn("binding-hypothesis", m.loss);
      } catch {
        diagnostics.warn("interaction-rejected", "候选关系无法核对 / Proposal rejected");
      }
    }
  }
  if (!m.outputs.length) diagnostics.warn("interaction-incomplete", m.loss);
  // Keep the source observations available separately from the live model.
  const original = new Set<Block>(nodes);
  const first = nodes[0];
  const block = { ...widget(m, "numeric-group"), blocks: nodes.flatMap((n) => n.blocks) };
  const observed = new Set<Block>();
  function observations(items: Block[]) {
    for (const [i, b] of items.entries()) {
      if (b.type !== "semantic") continue;
      if (b.layout && !["card", "group"].includes(b.layout.kind)) observations(b.blocks);
      if (!original.has(b)) continue;
      const c = b.interaction?.controls[0],
        before = items[i - 1];
      if (!c?.label || !before) continue;
      const label = c.label.replace(/\s*[(（][A-Za-z]\w*[)）]$/, "").trim();
      const captions =
        before.type === "semantic" && before.layout?.kind === "row" ? before.blocks : [before];
      if (captions.some((v) => v.type !== "paragraph")) continue;
      const parts = captions.map((v) =>
        v.type === "paragraph" ? inlineToPlainText(v.children).trim() : "",
      );
      if (
        parts[0] === label &&
        (parts.length === 1 ||
          (parts.length === 2 && parts[1].replace(/\s/g, "") === String(c.value) + (c.unit ?? "")))
      )
        observed.add(before);
    }
  }
  observations(blocks);
  if (m.outputs.length) for (const b of equations) observed.add(b);
  if (m.hypothesis) {
    for (const b of blocks) if (b.type === "semantic" && b.layout?.kind === "grid") observed.add(b);
  }
  block.blocks.push(...observed);
  function merge(items: Block[]): Block[] {
    return items.flatMap((b): Block[] => {
      if (observed.has(b)) return [];
      if (original.has(b)) return b === first ? [block] : [];
      if (b.type === "semantic" && b.layout && !["card", "group"].includes(b.layout.kind)) {
        const size = b.blocks.length;
        b.blocks = merge(b.blocks);
        if (size && !b.blocks.length && !b.layout.label && !b.layout.note) return [];
      }
      return [b];
    });
  }
  const result = merge(blocks);
  if (!m.outputs.length) {
    for (const b of result) {
      if (
        b.type === "semantic" &&
        b.layout?.kind === "grid" &&
        b.blocks.some(
          (item) =>
            item.type === "semantic" &&
            item.blocks.some((n) => n.type === "semantic" && n.layout?.tone),
        )
      ) {
        b.layout.note ??= "采集时的读数，不随输入变化 / Captured values, not linked";
      }
    }
  }
  return result;
}
export function recoverInteractions(blocks: Block[], diagnostics: DiagnosticsCollector, trial = false) {
  for (const b of blocks) {
    if (b.type !== "semantic" || !b.layout) continue;
    const scoped = ["card", "group"].includes(b.layout.kind)
      ? bindGroup(b.blocks, diagnostics, trial)
      : undefined;
    b.blocks = recoverInteractions(scoped ?? b.blocks, diagnostics, trial);
  }
  const result: Block[] = [];
  let pending: string[] = [];
  let controls: SemanticBlock[] = [];
  let relation = false,
    domain = false,
    recovered = false;
  function attempt(text: string, json = false) {
    try {
      const m = json ? validateModel(JSON.parse(text)) : formulas(text);
      if (!json && controls.length) {
        for (const control of controls) {
          const c = control.interaction?.controls[0];
          const dest = m.controls.find((item) => item.id === c?.id);
          if (dest && c?.label) dest.label = c.label;
          delete control.interaction;
        }
      }
      recovered = true;
      result.push(
        widget(m, json ? "ce-interaction" : controls.length ? "control + formula" : "formula"),
      );
      diagnostics.info("interaction-recovered", grade(m) + " · " + m.loss);
    } catch (e) {
      diagnostics.warn(
        "interaction-rejected",
        "交互证据不足、冲突或描述无效，保留原文。",
        String(e),
      );
    }
  }
  function flush() {
    if (pending.length) {
      const text = pending.join("\n");
      if (
        /^(?:range|number) /m.test(text) &&
        (!controls.length || pending.length > controls.length)
      )
        attempt(text);
      else if (/\\leq?|<=|≤/.test(text) && /\w+\(\w+\)\s*&?=/.test(text))
        diagnostics.warn(
          "interaction-incomplete",
          "缺少明确控件、步长或初始参数，未从单一快照推断行为。",
        );
      pending = [];
      controls = [];
    }
  }
  for (const block of blocks) {
    if (block.type === "code" && ["ce-model", "ce-interaction"].includes(block.lang ?? "")) {
      flush();
      result.push(block);
      attempt(block.code, block.lang === "ce-interaction");
      continue;
    }
    if (block.type === "semantic" && block.rule === "control-attributes@1" && block.interaction) {
      const c = block.interaction.controls[0];
      if (
        ["range", "number"].includes(c.kind) &&
        (block.interaction.evidence.startsWith("aria-label = " + c.id + " · ") ||
          block.interaction.evidence.startsWith("variable = " + c.id + " · "))
      ) {
        pending.push(declarationFor(c));
        controls.push(block);
        result.push(block);
        continue;
      }
    }
    const s =
      block.type === "math"
        ? block.tex
        : block.type === "paragraph" &&
            block.children.every((c) => ["text", "math", "break"].includes(c.type))
          ? inlineToPlainText(block.children)
          : "";
    if (block.type === "math") {
      relation ||= /\w+\(\w+\)\s*&?=/.test(s);
      domain ||= /\\leq?|<=|≤/.test(s);
    }
    if (
      s &&
      s.length <= 2048 &&
      (/^(?:range|number|alias|curve|cell|rect|bars|stacked|check) /.test(s) ||
        /^(?:\\begin\{aligned\}|\w+(?:\(\w+\))?\s*&?=)/.test(s) ||
        bounds.test(s))
    )
      pending.push(s);
    else if (
      !(pending.length && /^(?:公式|参数|初始条件|输出|Formula|Output|Parameters?)[：:]?$/i.test(s))
    )
      flush();
    result.push(block);
  }
  flush();
  if (relation && domain && !recovered)
    diagnostics.warn(
      "interaction-incomplete",
      "有参数方程与范围，但缺少可核对的初始值或控件信息。",
    );
  return result;
}
