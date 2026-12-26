import { JSDOM } from "jsdom";
// The Node entry installs an inert DOM in a headless process. No script
// execution, resource loader or file:// base is enabled.
if (typeof globalThis.document === "undefined") {
  const { window } = new JSDOM("<!doctype html>");
  for (const name of [
    "window",
    "document",
    "DOMParser",
    "Node",
    "Element",
    "HTMLElement",
    "HTMLAnchorElement",
    "HTMLInputElement",
    "NodeFilter",
    "XMLSerializer",
    "SVGElement",
  ])
    globalThis[name] = window[name];
}
