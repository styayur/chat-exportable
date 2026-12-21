import type { DiagnosticsCollector } from "./diagnostics";
import { mapBlocks } from "./ir";
import type { Block, Inline } from "./types";

// Match only paired delimiters, never reinterpret visible glyphs as missing TeX.
const pair =
  /(?<!\\)(?<!\b[A-Za-z]:)(\\{1,2})([[(])([\s\S]{1,6000}?)\1([\])])|\\begin\{(aligned|cases|[bpvVB]?matrix)\}[\s\S]{1,6000}?\\end\{\5\}|\$\$([^$]{1,6000})\$\$|(?<![\\$/\w])\$(?=[A-Za-z\\])([^$\n]{1,6000})(?<!\s)\$(?![\w$])/g;
export function recoverMath(blocks: Block[], plain: string, d: DiagnosticsCollector) {
  const rows =
    plain.length <= 64000 ? new Set(plain.split("\n").map((s) => s.trim())) : new Set<string>();
  return mapBlocks(blocks, (b) => {
    if (b.type !== "paragraph" && b.type !== "heading") return b;
    const children: Inline[] = [];
    let changed = false;
    let run = "",
      display = false;
    function flush() {
      if (!run) return;
      const text = run;
      run = "";
      let start = 0;
      if (text.length > 64000) {
        children.push({ type: "text", value: text });
        d.warn("math-scan-limit", "段落过长，保留原文。");
        return;
      }
      for (const match of text.matchAll(pair)) {
        const [raw, , open, body, close, env, dollars, inline] = match;
        if (open && (open === "[") !== (close === "]")) continue;
        const tex = (body ?? dollars ?? inline ?? raw).trim();
        if (!tex || tex.length > 6000) continue;
        const before = text.slice(start, match.index);
        if (before) children.push({ type: "text", value: before });
        changed = true;
        children.push({ type: "math", tex });
        display = !!(env || dollars || open === "[");
        d.info("math-recovered", "已从分段文本中的显式公式恢复排版。");
        start = match.index + raw.length;
      }
      if (
        !start &&
        rows.size &&
        text.length <= 6000 &&
        /^[A-Za-z0-9_+^=(){} -]+$/.test(text) &&
        text.includes("=")
      ) {
        const line = text.trim();
        if (rows.has("\\(" + line + "\\)") || rows.has("\\[" + line + "\\]")) {
          changed = true;
          children.push({ type: "math", tex: line });
          display = rows.has("\\[" + line + "\\]");
          d.info("math-plain-match", "纯文本分隔符与 HTML 公式逐字一致。");
          return;
        }
      }
      if (start < text.length) children.push({ type: "text", value: text.slice(start) });
    }
    if (!b.children.some((i) => i.type === "text" && /[\\$=]/.test(i.value))) return b;
    for (const i of b.children) {
      if (i.type === "text") run += i.value;
      else if (i.type === "break") run += "\n";
      else {
        flush();
        children.push(i);
      }
    }
    flush();
    if (!changed) return b;
    // Keep independent repetitions. Only merge adjacent encoded + literal copies
    // when the second channel contains exactly one such formula.
    if (
      children.length === 2 &&
      children[0].type === "math" &&
      children[1].type === "math" &&
      children[0].tex === children[1].tex &&
      b.children.some((i) => i.type === "math") &&
      plain.trim() === "\\(" + children[0].tex + "\\)"
    ) {
      children.pop();
      d.info("math-duplicate", "双通道确认重复公式，保留单份。");
    }
    if (display && children.length === 1 && children[0].type === "math" && b.type === "paragraph")
      return { type: "math", tex: children[0].tex };
    return { ...b, children };
  });
}
