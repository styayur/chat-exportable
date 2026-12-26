import { inlineToPlainText } from "../ir";
import type { Block, SemanticBlock } from "../types";
import type { DiagnosticsCollector } from "../diagnostics";
import { compile, grade, validateModel, type NumericModel,type Model, type Control, type Expr } from "./runtime";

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
    ")\\s+(" +
    num +
    ")\\s+(" +
    num +
    ")\\s+(" +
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
        min: +d[3],
        max: +d[4],
        step: +d[5],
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
    const a = assignment.exec(line);
    if (!a) throw Error("unsupported formula");
    if (a[2]) params.add(aliases.get(a[2]) ?? a[2]);
    m.outputs.push({ id: a[1], expr: resolve(expression(a[3])) });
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
export function recoverInteractions(blocks: Block[], diagnostics: DiagnosticsCollector) {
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
        for (const control of controls) delete control.interaction;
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
        pending.push(
          [c.kind, c.id, c.min, c.max, c.step, c.value, c.unit]
            .filter((v) => v !== undefined)
            .join(" "),
        );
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
