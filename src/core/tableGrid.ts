import type { TableBlock, TableCell } from "./types";
import { LIMITS, InputLimitError } from "./limits";
export function tableGrid(table: TableBlock) {
  type Cell = TableCell & { merge?: "restart" | "continue" };
  const active = new Map<number, { cell: Cell; end: number }>();
  let count = 0,
    width = 0;
  const rows = table.rows.map((row, i) => {
    let column = 0;
    const cells: Cell[] = [];
    function place(cell: Cell) {
      column += cell.colspan ?? 1;
      if (++count > LIMITS.maxTableCells || column > LIMITS.maxTableCells)
        throw new InputLimitError("input-too-large", "Table expansion limit");
      cells.push(cell);
    }
    function fill() {
      while (active.has(column)) {
        const item = active.get(column)!;
        if (item.end <= i) {
          active.delete(column);
          break;
        }
        place({ ...item.cell, blocks: [], merge: "continue" });
      }
    }
    for (const cell of row.cells) {
      fill();
      if ((cell.rowspan ?? 1) > 1) {
        active.set(column, { cell, end: i + (cell.rowspan ?? 1) });
        place({ ...cell, merge: "restart" });
      } else place(cell);
    }
    fill();
    width = Math.max(width, column);
    return { ...row, cells };
  });
  if (rows.length * width > LIMITS.maxTableCells * 4)
    throw new InputLimitError("input-too-large", "Table area limit");
  return { rows, width };
}
