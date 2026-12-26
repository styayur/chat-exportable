// Runs once, in the isolated world of the active tab after the popup click.
export function readScope(mode) {
  const turn =
    '[data-message-author-role], [data-role="assistant"], [data-role="user"], user-query, model-response';
  const selector =
    mode === "chart"
      ? "figure,table,svg,[role=img]"
      : mode === "group"
        ? "[role=group],figure,section"
        : turn;
  const selection = getSelection();
  const node = selection?.anchorNode;
  const focus = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  const regions =
    mode === "thread"
      ? Array.from(document.querySelectorAll(turn)).filter((el) => !el.parentElement?.closest(turn))
      : [focus?.closest?.(selector)];
  const skip =
    "script,style,noscript,template,iframe,form,textarea,button,object,embed,[hidden],[inert],[aria-hidden=true],[contenteditable]";
  const inFrame = (r) =>
    r.height > 0 &&
    r.width > 0 &&
    r.top >= 0 &&
    r.left >= 0 &&
    r.bottom <= innerHeight &&
    r.right <= innerWidth;
  let count = 0,
    chars = 0;
  const permitted = new Set(
    "p h1 h2 h3 h4 h5 h6 strong em code pre blockquote br ol ul li table tr th td figure figcaption a input svg g rect line circle text polyline".split(
      " ",
    ),
  );
  function visit(el, depth) {
    if (++count > 5000 || depth > 40 || chars > 64000)
      throw Error("Narrow the selection / 请缩小范围");
    if (
      el.matches(skip) ||
      el.closest(skip) ||
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
      return;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const name = el.localName;
    if (name === "input" && (!inFrame(r) || !["range", "checkbox"].includes(el.type))) return;
    if (name === "svg" && !inFrame(r)) return;
    const svg = el.namespaceURI === "http://www.w3.org/2000/svg";
    if (svg && !permitted.has(name)) return;
    const safe = svg
      ? document.createElementNS(el.namespaceURI, name)
      : document.createElement(permitted.has(name) ? name : "div");
    if (
      name === "a" &&
      /^https?:$/.test(el.protocol) &&
      !el.username &&
      !el.password &&
      !el.search &&
      !el.hash
    )
      safe.setAttribute("href", el.href);
    if (name === "input") {
      safe.type = el.type;
      if (el.type === "range") {
        for (const key of ["min", "max", "step"])
          if (el.hasAttribute(key)) safe.setAttribute(key, el.getAttribute(key));
        safe.setAttribute("value", String(el.valueAsNumber));
      } else if (el.checked) safe.setAttribute("checked", "");
    }
    if (svg) {
      for (const a of el.attributes)
        if (
          /^(?:x[12]?|y[12]?|cx|cy|r|width|height|viewBox|points)$/.test(a.name) &&
          /^[-\d., eE+]{1,2000}$/.test(a.value)
        )
          safe.setAttribute(a.name, a.value);
    }
    if (
      inFrame(r) &&
      ["range", "checkbox"].includes(el.type) &&
      /^[\p{L}\d() （）_-]{1,64}$/u.test(el.getAttribute("aria-label") ?? "")
    )
      safe.setAttribute("aria-label", el.getAttribute("aria-label"));
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const range = document.createRange();
        range.selectNodeContents(child);
        if (!inFrame(range.getBoundingClientRect())) continue;
        chars += child.length;
        if (chars > 64000) throw Error("Narrow the selection / 请缩小范围");
        safe.append(child.nodeValue);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const clean = visit(child, depth + 1);
        if (clean) safe.append(clean);
      }
    }
    if (safe.childNodes.length || name === "input" || svg || name === "br") return safe;
  }
  const result = [];
  for (const el of regions) {
    if (!el) continue;
    const role =
      el.localName === "user-query"
        ? "user"
        : el.localName === "model-response"
          ? "assistant"
          : (el.getAttribute("data-message-author-role") ?? el.getAttribute("data-role"));
    if (mode === "reply" && role !== "assistant") continue;
    const copy = visit(el, 0);
    if (!copy) continue;
    if (["assistant", "user"].includes(role)) copy.setAttribute("data-message-author-role", role);
    result.push(copy.outerHTML);
  }
  const html = result.join("\n");
  if (html.length > 150000) throw Error("Narrow the selection / 请缩小范围");
  return html;
}

export function importPreview(data) {
  if (
    location.origin !== "https://styayur.github.io" ||
    location.pathname !== "/chat-exportable/" ||
    !document.querySelector("#reading-view")?.hidden
  )
    return false;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type) => (type === data.mime ? data.value : ""), types: [data.mime] },
  });
  document.dispatchEvent(event);
  return true;
}
