import { afterEach } from "vitest";
import { resetHighlighterForTests } from "../src/render/highlighter";
import { clearMathCache } from "../src/render/math";

const cssGlobal = globalThis as unknown as { CSS?: { escape?: (value: string) => string } };
if (!cssGlobal.CSS) cssGlobal.CSS = {};
if (typeof cssGlobal.CSS.escape !== "function") {
  cssGlobal.CSS.escape = (value: string) =>
    value.replace(/([^a-zA-Z0-9_\u00a0-\uffff-])/g, "\\$1");
}

if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => undefined;
}
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

afterEach(() => {
  clearMathCache();
  resetHighlighterForTests();
  try {
    localStorage.clear();
  } catch {
    // storage unavailable
  }
  document.body.innerHTML = "";
});
