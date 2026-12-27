import katex from "katex";
import { LIMITS } from "../core/limits";

// Read only the presentation tree emitted by KaTeX. Unknown constructs keep their TeX.
export function equation(tex: string, xmlEscape: (v: string) => string) {
  if (!tex || tex.length > LIMITS.maxMathChars) return;
  try {
    const math = katex.renderToString(tex, {
      trust: false,
      throwOnError: true,
      output: "mathml",
      maxExpand: 500,
      maxSize: 40,
    });
    const root = new DOMParser()
      .parseFromString(math, "application/xml")
      .querySelector("semantics")?.firstElementChild;
    if (!root) return;
    let budget = 4000;
    function convert(node: Element, depth = 0): string {
      if (--budget < 0 || depth > 48) throw Error("Math limit");
      // A zero bar fraction (binomial) must never become a quotient.
      if (node.localName === "mfrac" && node.hasAttribute("linethickness"))
        throw Error("Nonstandard fraction");
      const variant = node.getAttribute("mathvariant");
      if (variant && !["normal", "italic"].includes(variant))
        throw Error("Significant math alphabet");
      const kids = Array.from(node.children, (c) => convert(c, depth + 1));
      const wrap = (name: string, fields: string[]) => {
        if (kids.length !== fields.length) throw Error("Unknown arity");
        return (
          "<m:" +
          name +
          ">" +
          fields.map((field, i) => "<m:" + field + ">" + kids[i] + "</m:" + field + ">").join("") +
          "</m:" +
          name +
          ">"
        );
      };
      switch (node.localName) {
        case "mrow":
          return kids.join("");
        case "mi":
        case "mn":
        case "mo":
        case "mtext":
          return (
            '<m:r><m:t xml:space="preserve">' + xmlEscape(node.textContent ?? "") + "</m:t></m:r>"
          );
        case "mspace":
          return '<m:r><m:t xml:space="preserve"> </m:t></m:r>';
        case "mfrac":
          return wrap("f", ["num", "den"]);
        case "msub":
          return wrap("sSub", ["e", "sub"]);
        case "msup":
          return wrap("sSup", ["e", "sup"]);
        case "msubsup":
          return wrap("sSubSup", ["e", "sub", "sup"]);
        case "msqrt":
          return (
            '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>' +
            kids.join("") +
            "</m:e></m:rad>"
          );
        case "mroot":
          kids.reverse();
          return wrap("rad", ["deg", "e"]);
        default:
          throw Error("Unsupported MathML");
      }
    }
    return "<m:oMath>" + convert(root) + "</m:oMath>";
  } catch {
    return;
  }
}
