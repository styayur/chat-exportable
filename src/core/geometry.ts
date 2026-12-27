// No source nodes, CSS strings, external references or caller-defined IDs are mounted.
// Local clip paths are resolved inside one drawing and renamed at materialization.
interface Shape {
  tag: string;
  attrs: [string, string][];
  children: Shape[];
  text?: string;
}
const tags =
  /^(svg|g|rect|path|circle|ellipse|line|polyline|polygon|text|title|desc|defs|clipPath)$/;
const paint =
  /^(fill|stroke|fill-opacity|stroke-opacity|opacity|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|fill-rule|font-size|font-weight|text-anchor)$/;
const idPattern = /^[a-zA-Z_][\w.-]{0,63}$/;
const local = /^url\(#([a-zA-Z_][\w.-]{0,63})\)$/;
export function safePaint(value: string) {
  return /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]{1,20}|rgba?\([\d., %]{5,48}\))$/i.test(
    value,
  );
}
function safe(name: string, value: string) {
  if (name === "fill" || name === "stroke") return safePaint(value);
  if (name === "d" || name === "points")
    return value.length <= 16000 && /^[0-9e.,+\sMmLlZzHhVvCcSsQqTtAa-]+$/.test(value);
  if (name === "transform")
    return (
      value.length <= 256 &&
      /^(?:(?:translate|scale|rotate|matrix|skewX|skewY)\([0-9., +\-]{1,100}\)[ ,]*){1,6}$/.test(
        value,
      )
    );
  if (name === "text-anchor") return /^(start|middle|end)$/.test(value);
  if (name === "stroke-linecap" || name === "stroke-linejoin")
    return /^(round|square|butt|miter|bevel)$/.test(value);
  if (name === "fill-rule") return /^(nonzero|evenodd)$/.test(value);
  if (name === "font-weight") return /^(bold|normal|[1-9]00)$/.test(value);
  if (name === "aria-label") return value.length <= 512;
  if ((name === "width" || name === "height") && value === "100%") return true;
  return (
    /^(viewBox|x|y|dx|dy|x1|y1|x2|y2|r|rx|ry|cx|cy|width|height|stroke-width|stroke-dasharray|font-size|opacity|fill-opacity|stroke-opacity)$/.test(
      name,
    ) &&
    value.length <= 64 &&
    /^[\d.,+\s-]+$/.test(value)
  );
}
function validated(root: Shape) {
  const ids = new Set<string>(),
    refs = new Set<string>();
  let count = 0;
  function check(shape: Shape, depth: number, clip: boolean) {
    if (
      ++count > 512 ||
      depth > 16 ||
      typeof shape.tag !== "string" ||
      !tags.test(shape.tag) ||
      (depth === 0 && shape.tag !== "svg") ||
      !Array.isArray(shape.attrs) ||
      !Array.isArray(shape.children) ||
      (shape.text !== undefined &&
        (typeof shape.text !== "string" || !/^(title|desc|text)$/.test(shape.tag)))
    )
      throw Error();
    const keys = new Set<string>();
    for (const pair of shape.attrs) {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error();
      const [name, value] = pair;
      if (typeof name !== "string" || typeof value !== "string" || keys.has(name)) throw Error();
      keys.add(name);
      if (name === "id" && shape.tag === "clipPath" && idPattern.test(value) && !ids.has(value))
        ids.add(value);
      else if (name === "clip-path" && !clip && shape.tag !== "clipPath" && local.test(value))
        refs.add(value.slice(5, -1));
      else if (!safe(name, value)) throw Error();
    }
    if (shape.tag === "clipPath" && (!keys.has("id") || clip)) throw Error();
    for (const child of shape.children) check(child, depth + 1, clip || shape.tag === "clipPath");
  }
  check(root, 0, false);
  for (const ref of refs) if (!ids.has(ref)) throw Error();
  return { root, ids, count };
}
export function readGeometry(el: Element) {
  let count = 0;
  function read(node: Element, depth: number): Shape {
    if (++count > 512 || depth > 16 || !tags.test(node.localName)) throw Error();
    const attrs = new Map<string, string>();
    for (const { name, value } of Array.from(node.attributes)) {
      if (["xmlns", "role", "class", "focusable"].includes(name) || name.startsWith("data-"))
        continue;
      if (name !== "style") attrs.set(name, value);
    }
    for (const decl of (node.getAttribute("style") ?? "").split(";")) {
      if (!decl.trim()) continue;
      const [k, v, extra] = decl.split(":").map((s) => s.trim());
      if (!paint.test(k) || !v || extra !== undefined) throw Error();
      attrs.set(k, v);
    }
    return {
      tag: node.localName,
      attrs: [...attrs],
      children: Array.from(node.children, (c) => read(c, depth + 1)),
      ...(/^(text|title|desc)$/.test(node.localName) ? { text: node.textContent ?? "" } : {}),
    };
  }
  try {
    const { root, count } = validated(read(el, 0));
    const geometry = JSON.stringify(root);
    if (geometry.length <= 100000 && count > 1) return geometry;
  } catch {
    /* labels only */
  }
}

let serial = 0;
export function createDiagram(doc: Document, geometry: string) {
  if (geometry.length > 100000) return;
  try {
    const { root, ids } = validated(JSON.parse(geometry));
    const names = new Map([...ids].map((id) => [id, "ce-clip-" + ++serial]));
    function draw(shape: Shape): Element {
      const node = doc.createElementNS("http://www.w3.org/2000/svg", shape.tag);
      for (const [name, value] of shape.attrs)
        node.setAttribute(
          name,
          name === "id"
            ? names.get(value)!
            : name === "clip-path"
              ? "url(#" + names.get(value.slice(5, -1)) + ")"
              : value,
        );
      if (shape.text) node.textContent = shape.text;
      for (const child of shape.children) node.append(draw(child));
      return node;
    }
    const svg = draw(root);
    const w = Number(svg.getAttribute("width")),
      h = Number(svg.getAttribute("height"));
    if (!svg.hasAttribute("viewBox") && w > 0 && h > 0)
      svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    return svg;
  } catch {
    return;
  }
}

// Only link marks by literal paint. Never derive a reading from a coordinate.
export function seriesMarks(geometry: string) {
  const marks = new Map<string, string[]>();
  function walk(shape: Shape, fill = "", stroke = "") {
    if (shape.tag === "defs" || shape.tag === "clipPath") return;
    const attr = new Map(shape.attrs);
    fill = attr.get("fill") ?? fill;
    stroke = attr.get("stroke") ?? stroke;
    if (/^(rect|path|circle|ellipse|line|polygon|polyline)$/.test(shape.tag)) {
      const color = (
        !fill || fill === "none" || shape.tag === "line" ? stroke : fill
      ).toLowerCase();
      if (color && color !== "none") {
        const values = marks.get(color) ?? [];
        values.push(
          attr.get("aria-label") ?? shape.children.find((c) => c.tag === "title")?.text ?? "",
        );
        marks.set(color, values);
      }
    }
    for (const child of shape.children) walk(child, fill, stroke);
  }
  if (geometry.length <= 100000) walk(validated(JSON.parse(geometry)).root);
  return marks;
}

// Only edit visible SVG text. Point titles and numerical geometry remain evidence.
export function diagramFields(geometry: string) {
  if (geometry.length > 100000) throw Error("Diagram limit");
  const { root } = validated(JSON.parse(geometry));
  const labels: Shape[] = [],
    transcript: Shape[] = [];
  function visit(shape: Shape) {
    if (shape.text?.trim()) {
      transcript.push(shape);
      if (shape.tag === "text") labels.push(shape);
    }
    shape.children.forEach(visit);
  }
  visit(root);
  return {
    labels: labels.map((n) => n.text!),
    replace(index: number, value: string) {
      if (!Number.isInteger(index) || !labels[index] || !value.trim() || value.length > 512)
        throw Error("Invalid diagram label");
      labels[index].text = value;
      const geometry = JSON.stringify(root);
      if (geometry.length > 100000) throw Error("Diagram limit");
      return {
        geometry,
        caption: transcript.map((n) => n.text!.trim().replace(/\s+/g, " ")).join(" · "),
      };
    },
  };
}
