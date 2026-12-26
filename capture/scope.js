// Runs once, in the isolated world of the active tab after the popup click.
export function readScope(mode) {
  const turn =
    '[data-message-author-role], [data-role="assistant"], [data-role="user"], user-query, model-response';
  const component = mode === "component";
  const selector = component
    ? "form,[role=form],[role=group],section,article,[data-quiz],[data-layout],fieldset"
    : mode === "chart"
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
    "script,style,noscript,template,iframe,textarea,select,object,embed,[hidden],[inert],[aria-hidden=true],[contenteditable]" +
    (component ? "" : ",form,button");
  // Never expose source names or identifiers. Only preserve equality locally.
  const keys = new Map();
  function key(value) {
    if (!keys.has(value)) keys.set(value, "ce" + (keys.size + 1));
    return keys.get(value);
  }
  if (
    component &&
    (!selection ||
      selection.isCollapsed ||
      !regions[0] ||
      !regions[0].contains(selection.focusNode))
  )
    return;
  if (
    component &&
    regions[0].querySelector(
      "input:not([type=radio],[type=checkbox],[type=range],[type=submit],[type=hidden]),textarea,[contenteditable]",
    )
  )
    return;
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
  if (component) for (const t of ["fieldset", "legend", "label", "button"]) permitted.add(t);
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
    if (
      name === "input" &&
      (!inFrame(r) ||
        !(component ? ["range", "checkbox", "radio"] : ["range", "checkbox"]).includes(el.type))
    )
      return;
    if (
      component &&
      name === "button" &&
      (!inFrame(r) ||
        !el.matches(
          "button[type=submit],form button:not([type]),[role=tab],[role=radio],[role=checkbox],button[aria-expanded]",
        ))
    )
      return;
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
    if (component && !svg) {
      const role = el.getAttribute("role");
      if (
        ["radio", "radiogroup", "checkbox", "group", "tab", "tablist", "tabpanel", "form"].includes(
          role,
        )
      )
        safe.setAttribute("role", role);
      if (name === "form") safe.setAttribute("role", "form");
      if (name === "button" && el.type === "submit") safe.setAttribute("type", "submit");
      if (["radio", "checkbox"].includes(el.type) && el.name)
        safe.setAttribute("name", key("name" + el.name));
      if (el.id) safe.id = key("id" + el.id);
      for (const k of ["aria-controls", "aria-labelledby", "for"]) {
        const id = el.getAttribute(k);
        if (id) safe.setAttribute(k, key("id" + id));
      }
      for (const k of [
        "aria-expanded",
        "aria-checked",
        "aria-selected",
        "aria-required",
        "aria-disabled",
      ])
        if (["true", "false"].includes(el.getAttribute(k)))
          safe.setAttribute(k, el.getAttribute(k));
      if (el.required) safe.setAttribute("required", "");
      if (el.disabled) safe.setAttribute("disabled", "");
      if (["div", "section", "article", "figure"].includes(name)) {
        const css = getComputedStyle(el);
        if (css.display === "grid") {
          safe.setAttribute("data-layout", "grid");
          safe.className = "grid-cols-" + Math.min(12, css.gridTemplateColumns.split(/ +/).length);
        } else if (css.display === "flex")
          safe.setAttribute(
            "data-layout",
            css.flexDirection.startsWith("column") ? "column" : "row",
          );
        if (
          parseFloat(css.borderTopWidth) > 0 ||
          (parseFloat(css.borderRadius) > 0 && parseFloat(css.paddingLeft) > 0)
        )
          safe.setAttribute("data-card", "");
      }
    }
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
      ["range", "checkbox", "radio"].includes(el.type) &&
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
