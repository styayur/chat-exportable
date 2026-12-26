import { createHash, webcrypto } from "node:crypto";
import { it, expect, vi } from "vitest";
import {
  captureSHA256,
  capturedInput,
  originalEvidence,
  parse,
  createDraft,
  exportJSON,
  recoveryLog,
  validate,
  createHistory,
} from "../../src/sdk";
import { restoreSession, saveSession } from "../../src/ui/sessions";
import { regionSource } from "../../src/core/reconstruction";

const grid = "Name\tUnit\nWest\t34\nEast\t21";
it("keeps the exact capture across edits, history and attempts to mutate SDK evidence", async () => {
  vi.stubGlobal("crypto", webcrypto);
  try {
    const input = { html: "<p>🌊</p><!--private sentinel-->", text: "🌊\r\n" };
    const key = createHash("sha256")
      .update(JSON.stringify([input.html, input.text]))
      .digest("hex");
    const doc = parse(input);
    input.text = "replaced";
    const source = originalEvidence(doc);
    source.nodes.length = 0;
    source.spans.clear();
    expect(originalEvidence(doc).nodes.length).toBeGreaterThan(0);
    expect(Object.isFrozen(capturedInput(doc))).toBe(true);
    expect(() => {
      doc.source.raw.html = "";
    }).toThrow();
    expect(await captureSHA256(doc)).toBe(key);
    expect(exportJSON(doc)).not.toContain("private sentinel");
    const h = createHistory(doc);
    for (const d of [h.reset(), h.undo(), h.redo()]) expect(await captureSHA256(d)).toBe(key);
    const first = parse("Original");
    const revised = createDraft(first).parse("text", "Change", first).conversation;
    expect(capturedInput(revised)?.text).toBe("Original");
    expect(await captureSHA256(revised)).toBe(await captureSHA256(first));
    expect(await captureSHA256(validate(exportJSON(first)))).not.toBe(await captureSHA256(first));
    const saved = saveSession(doc);
    if (!saved.ok) throw Error();
    const opened = restoreSession(saved.session);
    if (!opened.ok) throw Error();
    expect(await captureSHA256(opened.result.conversation)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
it.each(["cancel", "failure"])("rolls back prior regions on a later %s", (mode) => {
  const controller = new AbortController();
  const text = grid + "\n\n" + grid.replace("West", "South");
  let count = 0;
  const d = parse(text, {
    reconstruction: {
      signal: controller.signal,
      onStep(e) {
        if (e.algorithm === "aligned" && e.stage === "validate" && ++count === 2) {
          if (mode === "cancel") controller.abort();
          else throw Error("interrupt");
        }
      },
    },
  });
  expect(count).toBe(2);
  expect(d.messages).toEqual(parse(text, { reconstruction: false }).messages);
  expect(d.diagnostics.some((x) => x.code === "reconstruction-interrupted")).toBe(true);
  expect(recoveryLog(d).every((x) => x.trace.includes("rolled-back"))).toBe(true);
  expect(d.source.raw.text).toBe(text);
});
it("keeps the original paragraph separate from selected content and imported claims", () => {
  const d = parse(grid);
  const b = d.messages[0].blocks[0];
  const expected = parse(grid, { reconstruction: false }).messages[0].blocks;
  expect(regionSource(b)).toEqual(expected);
  regionSource(b)!.length = 0;
  expect(regionSource(b)).toEqual(expected);
  const restored = validate(exportJSON(d));
  expect(regionSource(restored.messages[0].blocks[0])).toBeUndefined();
  expect(recoveryLog(restored)).toEqual([]);
});
it("handles long text, interrupted structure and excessive nesting without creating connections", () => {
  const text = "a\tb\n".repeat(10000);
  const d = parse(text);
  expect(d.source.raw.text).toBe(text);
  expect(d.diagnostics.map((x) => x.code)).toContain("reconstruction-limit");
  for (const s of ["one →\ntwo ↔", "slider [0..5]\ny = ?", "\\sqrt{1"]) {
    expect(
      parse(s)
        .messages.flatMap((m) => m.blocks)
        .some((b) => b.type === "semantic" && (b.interaction || b.layout?.arrow)),
    ).toBe(false);
  }
  const nested = { html: "<div>".repeat(300) + "value" + "</div>".repeat(300), text: "value" };
  try {
    expect(parse(nested).source.raw).toEqual(nested);
  } catch (e) {
    expect(e).toHaveProperty("name", "InputLimitError");
  }
});

it("quarantines executable HTML before evidence extraction, preserving inert labels", async () => {
  const { parseHtmlDocument } = await import("../../src/core/adapters/html");
  const tree = parseHtmlDocument(
    '<p onclick="bad()">safe</p><script>bad()</script><iframe srcdoc="x"></iframe><a href="javascript:bad()">label</a>',
  );
  expect(tree.querySelector("script,iframe,[onclick],a[href]")).toBeNull();
  expect(tree.body.textContent).toBe("safelabel");
  expect(tree.defaultView).toBeNull();
});

it("keeps markup beside comments and reports sanitized Markdown fragments", () => {
  const d = parse(
    "# Section\n\n<!-- note --><p>kept</p>\n\n<script>bad()</script>\n\n<!-- another note -->",
  );
  expect(JSON.stringify(d.messages)).toContain("kept");
  expect(JSON.stringify(d.messages)).not.toContain("bad()");
  expect(d.diagnostics.map((x) => x.code)).toContain("unsafe-html-removed");
});
