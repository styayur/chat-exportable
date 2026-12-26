import { inlineToPlainText } from "../ir";
import type { Block } from "../types";
import type { Control } from "./runtime";

const storage = ["B", "KB", "MB", "GB", "TB"];
const units = ["", "g", "kg", "m", "cm", "mm", "L", "ml", "s", "h", ...storage];

// A hypothesis only. Require a unique product for EVERY cell, a consistent
// chain of factors and exact agreement with the printed decimal values.
export function productProposal(blocks: Block[], controls: Control[]) {
  if (
    controls.length < 2 ||
    controls.length > 6 ||
    controls.some(
      (c) =>
        c.initial <= 0 ||
        (c.unit &&
          !units.includes(c.unit) &&
          !["件", "个", "张", "份", "页", "次", "台", "本", "pcs"].includes(c.unit)),
    )
  )
    return;
  const grids = blocks.filter((b) => b.type === "semantic" && b.layout?.kind === "grid");
  const grid = grids[0];
  if (
    grids.length !== 1 ||
    grid.type !== "semantic" ||
    grid.blocks.length < 2 ||
    grid.blocks.length > 6
  )
    return;
  const proposal: string[] = [],
    labels: string[] = [],
    precision: number[] = [];
  let used = 0;
  for (const [index, cell] of grid.blocks.entries()) {
    if (cell.type !== "semantic" || cell.blocks.length !== 2) return;
    const [field, num] = cell.blocks;
    const caption =
      field.type === "semantic" &&
      field.rule === "component-field@1" &&
      field.source === "caption" &&
      field.blocks.length === 1
        ? field.blocks[0]
        : field;
    if (
      caption.type !== "paragraph" ||
      num.type !== "semantic" ||
      !num.layout?.tone ||
      num.blocks.length !== 1 ||
      num.blocks[0].type !== "paragraph"
    )
      return;
    const label = inlineToPlainText(caption.children).trim();
    const input = inlineToPlainText(num.blocks[0].children).trim();
    if (!label || label.length > 80 || input.length > 64) return;
    const parts = /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([A-Za-z一-龥]{1,10})?$/.exec(input);
    if (!parts) return;
    const expected = Number(parts[1].replaceAll(",", "") + (parts[2] ?? "")),
      unit = parts[3] ?? "";
    if (expected <= 0 || !units.includes(unit)) return;
    const matches = [];
    for (let mask = 1; mask < 1 << controls.length; mask++) {
      if ((mask & used) !== used || mask === used) continue;
      const factors = controls.filter((_, i) => mask & (1 << i));
      if (factors.length < 2) continue;
      const measured = factors.filter((c) => c.unit && units.includes(c.unit));
      if (measured.length > 1) continue;
      // The derived quantity can enter the chain only at the final cell.
      if (measured.length && index !== grid.blocks.length - 1) continue;
      const from = measured[0]?.unit ?? "";
      let divisor = 1;
      if (from !== unit) {
        if (!storage.includes(from) || !storage.includes(unit)) continue;
        divisor = 1000 ** (storage.indexOf(unit) - storage.indexOf(from));
      }
      const value = factors.reduce((n, c) => n * c.initial, 1) / divisor;
      if (Math.abs(value - expected) > 1e-10 * expected) continue;
      const ids = controls.filter((_, i) => mask & ~used & (1 << i)).map((c) => c.id);
      if (used) ids.unshift("result" + index);
      matches.push({ mask, expr: ids.join("*") + (divisor === 1 ? "" : "/" + divisor) });
    }
    if (matches.length !== 1) return;
    used = matches[0].mask;
    const name = "result" + (index + 1);
    labels.push(label);
    precision.push(Math.min(8, parts[2]?.slice(1).length ?? 0));
    proposal.push(
      name + "=" + matches[0].expr + (unit ? " [" + unit + "]" : ""),
      "check " + name + "=" + expected,
    );
  }
  if (used !== (1 << controls.length) - 1) return;
  return { proposal, labels, precision };
}
