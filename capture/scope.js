// Runs once, in the isolated world of the active tab after the popup click.
export function readScope(mode) {
  const turn =
    '[data-message-author-role], [data-dil-response], [data-user-message-bubble], [data-role="assistant"], [data-role="user"], user-query, model-response';
  const component = mode === "component";
  const selector = component
    ? "[data-d-component=card],form,[role=form],[role=group],section,article,[data-quiz],[data-layout],fieldset"
    : mode === "chart"
      ? "figure,table,svg,[role=img]"
      : mode === "group"
        ? "[role=group],figure,section"
        : turn;
  const selection = getSelection();
  const node = selection?.anchorNode;
  const focus = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  // A plain div may be the only boundary of a visible widget. Prefer the
  // nearest bordered/padded card containing both ends of the selection.
  let card;
  if (component && focus && !selection.isCollapsed) {
    for (let p = focus; p && p !== document.body; p = p.parentElement) {
      if (p.matches(selector)) break;
      if (!p.matches("div") || !p.contains(selection.focusNode)) continue;
      const css = getComputedStyle(p);
      if (
        parseFloat(css.paddingLeft) > 0 &&
        (parseFloat(css.borderRadius) > 0 || parseFloat(css.borderTopWidth) > 0)
      ) {
        card = p;
        break;
      }
    }
  }
  const regions =
    mode === "thread"
      ? Array.from(document.querySelectorAll(turn)).filter((el) => !el.parentElement?.closest(turn))
      : [card ?? focus?.closest?.(selector)];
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
      "input:not([type=radio],[type=checkbox],[type=range],[type=number],[type=submit],[type=hidden]),textarea,[contenteditable]",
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
  if (component)
    for (const t of ["fieldset", "legend", "label", "button", "progress", "meter", "span", "hr"])
      permitted.add(t);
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
        !(component ? ["range", "number", "checkbox", "radio"] : ["range", "checkbox"]).includes(
          el.type,
        ))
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
    if (name === "input" && el.type === "number" && !component) return;
    if (
      name === "input" &&
      el.type === "number" &&
      (el.autocomplete || el.closest("form,[role=form]") || !Number.isFinite(el.valueAsNumber))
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
      if (role === "slider" && !inFrame(r)) return;
      const part = el.getAttribute("data-d-component");
      if (
        [
          "card",
          "grid",
          "grid-item",
          "slider",
          "row",
          "label",
          "caption",
          "divider",
          "spacer",
        ].includes(part)
      )
        safe.setAttribute("data-d-component", part);
      if (el.hasAttribute("data-w-component")) safe.setAttribute("data-w-component", "");
      if (
        inFrame(r) &&
        (role === "progressbar" ||
          role === "meter" ||
          role === "slider" ||
          name === "progress" ||
          name === "meter")
      ) {
        if (["progressbar", "meter", "slider"].includes(role)) safe.setAttribute("role", role);
        for (const key of [
          "min",
          "max",
          "value",
          "step",
          "aria-valuemin",
          "aria-valuemax",
          "aria-valuenow",
        ]) {
          const val = el.getAttribute(key);
          if (val?.trim() && val.length <= 32 && Number.isFinite(Number(val)))
            safe.setAttribute(key, val);
        }
      }
      if (
        inFrame(r) &&
        ["div", "span", "strong", "b", "p", "output", "h1", "h2", "h3", "h4", "h5", "h6"].includes(
          name,
        ) &&
        (!el.childElementCount || el.hasAttribute("data-d-tabular-nums")) &&
        /^[≈~<>+\-−]?\s*\d/.test(el.textContent.trim())
      ) {
        const css = getComputedStyle(el);
        if (/^rgb\(\d+, \d+, \d+\)$/.test(css.color)) safe.style.color = css.color;
        if (
          el.hasAttribute("data-d-tabular-nums") ||
          (parseFloat(css.fontSize) >= 20 && Number(css.fontWeight) >= 600)
        )
          safe.setAttribute("data-metric", "");
      }
      // Empty painted segments have no text nodes. Measure only a fully
      // visible horizontal track. No arbitrary source CSS is serialized.
      if (
        inFrame(r) &&
        r.height <= 64 &&
        el.childElementCount > 0 &&
        el.childElementCount <= 16 &&
        !el.textContent.trim() &&
        ["div", "span"].includes(name) &&
        getComputedStyle(el).direction === "ltr"
      ) {
        const pieces = [];
        let edge = r.left;
        for (const c of el.children) {
          const box = c.getBoundingClientRect(),
            css = getComputedStyle(c);
          if (
            !c.matches("div,span,i,b") ||
            c.childNodes.length ||
            !inFrame(box) ||
            !c.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            Math.abs(box.left - edge) > 1 ||
            Math.abs(box.top - r.top) > 1 ||
            box.right > r.right + 0.1 ||
            !/^rgb\(\d+, \d+, \d+\)$/.test(css.backgroundColor)
          )
            break;
          const part = document.createElement("span");
          part.setAttribute("data-share", String((100 * box.width) / r.width) + "%");
          part.style.backgroundColor = css.backgroundColor;
          pieces.push(part);
          edge = box.right;
        }
        if (pieces.length === el.childElementCount) {
          safe.append(...pieces);
          return safe;
        }
      }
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
        if (css.justifyContent === "space-between") safe.setAttribute("data-spread", "");
        if (css.display === "grid") {
          safe.setAttribute("data-layout", "grid");
          safe.className = "grid-cols-" + Math.min(12, css.gridTemplateColumns.split(/ +/).length);
        } else if (
          css.display === "flex" &&
          !["card", "slider", "grid-item"].includes(part) &&
          !el.hasAttribute("data-w-component")
        )
          safe.setAttribute(
            "data-layout",
            css.flexDirection.startsWith("column") ? "column" : "row",
          );
        if (
          part === "card" ||
          parseFloat(css.borderTopWidth) > 0 ||
          (parseFloat(css.borderRadius) > 0 && parseFloat(css.paddingLeft) > 0)
        )
          safe.setAttribute("data-card", "");
      }
    }
    if (name === "input") {
      safe.type = el.type;
      if (el.type === "range" || el.type === "number") {
        if (component) {
          const unit = el.getAttribute("data-unit");
          if (/^[a-zA-Zµμ°℃%一-龥²³/]{1,12}$/.test(unit ?? ""))
            safe.setAttribute("data-unit", unit);
        }
        for (const key of ["min", "max", "step"])
          if (el.hasAttribute(key)) {
            const raw = el.getAttribute(key);
            if (
              !raw.trim() ||
              raw.length > 32 ||
              !(Number.isFinite(Number(raw)) || (key === "step" && raw === "any"))
            )
              return;
            safe.setAttribute(key, raw);
          }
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
      (["range", "number", "checkbox", "radio"].includes(el.type) ||
        safe.matches("progress,meter,[role=progressbar],[role=slider]")) &&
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
    if (
      safe.childNodes.length ||
      name === "input" ||
      svg ||
      name === "br" ||
      safe.matches("hr,progress,meter,[role=progressbar],[role=meter],[role=slider]")
    )
      return safe;
  }
  const result = [];
  for (const el of regions) {
    if (!el) continue;
    const role =
      el.localName === "user-query" || el.hasAttribute("data-user-message-bubble")
        ? "user"
        : el.localName === "model-response" || el.hasAttribute("data-dil-response")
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
