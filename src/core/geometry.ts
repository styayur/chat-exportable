// A closed vocabulary. No URL references, CSS, IDs, animation, external
// resources or foreign namespaces. Rebuild even trusted-looking JSON.
interface Shape {
  tag: string;
  attrs: [string, string][];
  children: Shape[];
  text?: string;
}
const tags = /^(svg|g|rect|path|circle|ellipse|line|polyline|polygon|text|title|desc)$/;
function safe(name: string, value: string) {
  if (name === "fill" || name === "stroke") return /^(?:#[0-9a-f]{3,8}|[a-z]{1,20})$/i.test(value);
  if (name === "d" || name === "points")
    return value.length <= 16000 && /^[0-9e.,+\sMmLlZzHhVvCcSsQqTtAa-]+$/.test(value);
  return (
    /^(viewBox|x|y|x1|y1|x2|y2|r|rx|ry|cx|cy|width|height|stroke-width|font-size|opacity)$/.test(
      name,
    ) &&
    value.length <= 64 &&
    /^[\d.,+\s-]+$/.test(value)
  );
}
export function readGeometry(el: Element) {
  let count = 0;
  function read(node: Element, depth: number): Shape {
    if (++count > 512 || depth > 16 || !tags.test(node.localName)) throw Error();
    const attrs: [string, string][] = [];
    for (const { name, value } of Array.from(node.attributes)) {
      if (["xmlns", "role", "aria-label"].includes(name)) continue;
      if (!safe(name, value)) throw Error();
      attrs.push([name, value]);
    }
    return {
      tag: node.localName,
      attrs,
      children: Array.from(node.children, (c) => read(c, depth + 1)),
      ...(/^(text|title|desc)$/.test(node.localName) ? { text: node.textContent ?? "" } : {}),
    };
  }
  try {
    const geometry = JSON.stringify(read(el, 0));
    if (geometry.length <= 100000 && count > 1) return geometry;
  } catch {
    /* fall back to labels */
  }
}

export function createDiagram(doc: Document, geometry: string) {
  if (geometry.length > 100000) return;
  let count = 0;
  function draw(shape: Shape, depth: number): Element {
    if (
      ++count > 512 ||
      depth > 16 ||
      typeof shape.tag !== "string" ||
      !tags.test(shape.tag) ||
      (!depth && shape.tag !== "svg") ||
      !Array.isArray(shape.attrs) ||
      !Array.isArray(shape.children)
    )
      throw Error();
    const node = doc.createElementNS("http://www.w3.org/2000/svg", shape.tag);
    for (const [name, value] of shape.attrs) {
      if (typeof name !== "string" || typeof value !== "string" || !safe(name, value))
        throw Error();
      node.setAttribute(name, value);
    }
    if (typeof shape.text === "string") node.textContent = shape.text;
    for (const child of shape.children) node.append(draw(child, depth + 1));
    return node;
  }
  try {
    return draw(JSON.parse(geometry), 0);
  } catch {
    return;
  }
}
