import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { renderConversationInto } from "../../src/render/renderConversation";
import { createFakeHighlighter, diagnosticCodes, fakeMermaidRenderer, fixture } from "../helpers";

interface ManifestEntry {
  id: string;
  path: string;
  provenance: string;
  capturedAt: string | null;
  source: string;
  description: string;
  expectations: {
    format?: string;
    adapter?: string;
    minMessages?: number;
    roles?: string[];
    mustDiagnose?: string[];
    mustNotExecuteScript?: boolean;
  };
}

interface Manifest {
  note: string;
  fixtures: ManifestEntry[];
}

const manifest = JSON.parse(fixture("manifest.json")) as Manifest;

describe("fixture manifest provenance", () => {
  it("marks every fixture as synthetic and uncaptured", () => {
    expect(manifest.fixtures.length).toBeGreaterThanOrEqual(4);
    for (const entry of manifest.fixtures) {
      expect(entry.provenance, entry.id).toBe("synthetic");
      expect(entry.capturedAt, entry.id).toBeNull();
    }
    expect(manifest.note).toContain("synthetic");
  });
});

describe.each(manifest.fixtures)("fixture: $id", (entry) => {
  it("meets its declared expectations", async () => {
    const content = fixture(entry.path.split("/").pop() ?? "");
    const input = entry.path.endsWith(".html")
      ? { html: content, text: "" }
      : { html: "", text: content };
    const { conversation } = buildConversation(input);
    const exp = entry.expectations;

    if (exp.format) expect(conversation.source.format).toBe(exp.format);
    if (exp.adapter) expect(conversation.source.adapter).toBe(exp.adapter);
    if (exp.minMessages !== undefined) {
      expect(conversation.messages.length).toBeGreaterThanOrEqual(exp.minMessages);
    }
    if (exp.roles) {
      expect([...new Set(conversation.messages.map((m) => m.role))]).toEqual(
        expect.arrayContaining(exp.roles),
      );
    }
    if (exp.mustDiagnose) {
      expect(diagnosticCodes(conversation)).toEqual(expect.arrayContaining(exp.mustDiagnose));
    }
    if (exp.mustNotExecuteScript) {
      const container = document.createElement("article");
      document.body.appendChild(container);
      await renderConversationInto(container, conversation, {
        mode: "app",
        locale: "en",
        highlighter: createFakeHighlighter(),
        mermaidRenderer: fakeMermaidRenderer,
      });
      expect(container.querySelectorAll("script")).toHaveLength(0);
      expect((window as unknown as { __mdPwned?: boolean }).__mdPwned).toBeUndefined();
      expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
      expect((window as unknown as { __clobbered?: boolean }).__clobbered).toBeUndefined();
    }
  });
});
