import { it, expect, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { buildConversation } from "../../src/core/conversation";
import { exportDOCX } from "../../src/export/exportDocx";
import { exportEPUB } from "../../src/export/epub";
import { readZip } from "../../src/export/zip";
import { equation } from "../../src/export/omml";
import { fixture } from "../helpers";
it("uses explicit series labels for Word and rejects fractions without a bar", () => {
  const doc = buildConversation({ text: "", html: fixture("relations.html") }).conversation;
  const xml = new TextDecoder().decode(exportDOCX(doc));
  expect(xml).toContain('w:color w:val="3677de"');
  expect(xml).toContain("10 KB · 8.6 ms   /   100 KB · 33.2 ms");
  expect(equation("\\binom{x}{y}", (s) => s)).toBeUndefined();
});
it("builds a navigable experimental EPUB without a remote subresource", async () => {
  vi.stubGlobal("crypto", webcrypto);
  try {
    const doc = buildConversation({ text: "", html: fixture("relations.html") }).conversation;
    const parts = readZip(await exportEPUB(doc, "zh"));
    expect(Object.keys(parts)[0]).toBe("mimetype");
    const content = new TextDecoder().decode(parts["book/content.xhtml"]);
    expect(content).not.toMatch(/<script|src="http/i);
    expect(content).toContain("15996c");
    expect(new TextDecoder().decode(parts["book/nav.xhtml"])).toContain(
      'href="content.xhtml#ce-msg-1"',
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
