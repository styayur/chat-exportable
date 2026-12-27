import { seriesMarks } from "./geometry";
import { nodeEntries } from "./identity";
import { connections } from "./layout";
import type { Conversation } from "./types";
import type { Expr } from "./interaction/runtime";

type Relation = "contains" | "references" | "visual" | "depends";
interface Edge {
  type: Relation;
  from: string;
  to: string;
  label?: string;
}
interface Vertex {
  id: string;
  kind: string;
  sources: number[];
  evidence: "explicit" | "inferred" | "unknown" | "declared";
  value?: string;
}
export function componentGraph(doc: Conversation) {
  const nodes: Vertex[] = [],
    edges: Edge[] = [];
  const entries = nodeEntries(doc);
  const primary = new Map(
    entries
      .filter((e) => e.kind !== "interaction" && e.kind !== "geometry")
      .map((e) => [e.node, e.id]),
  );
  const targets = new Map<string, string>();
  const declared = doc.source.format === "conversation-json";
  for (const e of entries) {
    const { node, id, sources } = e;
    const parent = e.parent && primary.get(e.parent.node);
    if (parent) edges.push({ type: "contains", from: parent, to: id });
    const sem = "type" in node && node.type === "semantic" ? node : null;
    const kind =
      sem?.layout?.kind ??
      (e.kind === "interaction"
        ? sem?.interaction?.version === 2
          ? sem.interaction.kind
          : "numeric"
        : e.kind);
    const evidence = declared
      ? "declared"
      : sem?.level === "partial"
        ? "unknown"
        : sem?.level === "reconstructed"
          ? "inferred"
          : sources.length || sem?.level === "exact"
            ? "explicit"
            : "unknown";
    nodes.push({ id, kind, sources, evidence });
    if (sem?.rule === "chart-frame@1") {
      const drawings = sem.blocks.filter((b) => b.type === "semantic" && b.geometry);
      const legends = sem.blocks.filter((b) => b.type === "semantic" && b.rule === "legend@1");
      const chart = drawings[0],
        key = legends[0];
      if (
        drawings.length === 1 &&
        legends.length === 1 &&
        chart?.type === "semantic" &&
        chart.geometry &&
        key?.type === "semantic"
      ) {
        const colors = seriesMarks(chart.geometry);
        const keys = key.blocks.map((b) =>
          b.type === "semantic" ? b.layout?.swatch?.toLowerCase() : undefined,
        );
        keys.forEach((color, i) => {
          if (!color || keys.indexOf(color) !== keys.lastIndexOf(color)) return;
          const labels = colors.get(color);
          if (!labels) return;
          const series = primary.get(key.blocks[i])!;
          labels.forEach((value, j) => {
            const mark = series + ":mark:" + j;
            nodes.push({
              id: mark,
              kind: "mark",
              sources,
              evidence: declared ? "declared" : "inferred",
              value,
            });
            edges.push(
              { type: "contains", from: primary.get(chart)!, to: mark },
              { type: "visual", from: series, to: mark, label: color },
            );
          });
        });
      }
    }
    if ("type" in node && node.type === "link") {
      let target = targets.get(node.href);
      if (!target) {
        target = "url:" + targets.size;
        targets.set(node.href, target);
        nodes.push({ id: target, kind: "url", sources, evidence, value: node.href });
      }
      edges.push({ type: "references", from: id, to: target });
    }
    if (e.kind === "interaction" && sem?.interaction) {
      const model = sem.interaction;
      for (const field of [...model.controls, ...model.outputs]) {
        const key = id + ":" + field.id;
        nodes.push({ id: key, kind: "expr" in field ? "output" : field.kind, sources, evidence });
        edges.push({ type: "contains", from: id, to: key });
        if ("expr" in field) {
          const refs = new Set<string>();
          const walk = (x: Expr) => {
            if (typeof x === "string") refs.add(x);
            else if (Array.isArray(x)) x.slice(1).forEach(walk);
          };
          walk(field.expr);
          for (const ref of refs) edges.push({ type: "depends", from: key, to: id + ":" + ref });
        }
      }
    }
  }
  for (const link of connections(doc))
    if (link.from && link.to)
      edges.push({ type: "visual", from: link.from, to: link.to, label: link.arrow });
  return { version: 1 as const, nodes, edges };
}
