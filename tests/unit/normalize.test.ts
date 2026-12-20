import { describe, expect, it } from "vitest";
import { DiagnosticsCollector } from "../../src/core/diagnostics";
import { normalizeLang } from "../../src/core/sanitize";
import { normalizeMessages } from "../../src/core/normalize";
import { InputLimitError, LIMITS } from "../../src/core/limits";
import type { CodeBlock, MathBlock } from "../../src/core/types";
import type { ParsedMessage } from "../../src/core/adapters/types";

function normalize(parsed: ParsedMessage[]) {
  const diagnostics = new DiagnosticsCollector();
  const messages = normalizeMessages(parsed, diagnostics);
  return { messages, diagnostics };
}

describe("normalizeMessages", () => {
  it("assigns deterministic ids and skips empty messages", () => {
    const { messages } = normalize([
      { role: "unknown", blocks: [] },
      { role: "user", blocks: [{ type: "paragraph", children: [{ type: "text", value: "hi" }] }] },
      {
        role: "assistant",
        roleLabel: "Custom",
        blocks: [{ type: "paragraph", children: [{ type: "text", value: "hello" }] }],
      },
    ]);
    expect(messages.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(messages[1].roleLabel).toBe("Custom");
  });

  it("throws for empty documents and excessive messages", () => {
    expect(() => normalize([])).toThrow(InputLimitError);
    const many: ParsedMessage[] = Array.from({ length: LIMITS.maxMessages + 1 }, () => ({
      role: "user",
      blocks: [{ type: "paragraph", children: [{ type: "text", value: "x" }] }],
    }));
    expect(() => normalize(many)).toThrow(/Message count exceeds/);
  });

  it("normalizes language aliases and converts mermaid fences into mermaid blocks", () => {
    const { messages } = normalize([
      {
        role: "unknown",
        blocks: [
          { type: "code", lang: "language-ts", code: "const a = 1;" },
          { type: "code", lang: "mermaid", code: "graph TD\nA-->B" },
          { type: "code", lang: "plaintext", code: "raw text" },
          { type: "code", lang: "unknownlang", code: "x" },
        ],
      },
    ]);
    const blocks = messages[0].blocks;
    expect(blocks[0].type).toBe("code");
    expect(blocks[0].type === "code" && blocks[0].lang).toBe("typescript");
    expect(blocks[1].type).toBe("mermaid");
    expect(blocks[2].type === "code" && blocks[2].lang).toBeUndefined();
    expect(blocks[3].type === "code" && blocks[3].lang).toBe("unknownlang");
    expect(normalizeLang("language-ts")).toBe("typescript");
  });

  it("degrades excessive mermaid blocks to plain code with diagnostics", () => {
    const blocks = Array.from({ length: LIMITS.maxMermaidDiagrams + 2 }, (_, i) => ({
      type: "mermaid" as const,
      code: `graph TD\nA${i}-->B`,
    }));
    const { messages, diagnostics } = normalize([{ role: "unknown", blocks }]);
    expect(messages[0].blocks.filter((b) => b.type === "mermaid")).toHaveLength(
      LIMITS.maxMermaidDiagrams,
    );
    const degraded = messages[0].blocks.filter((b): b is CodeBlock => b.type === "code");
    expect(degraded).toHaveLength(2);
    expect(degraded[0].highlight).toBe(false);
    expect(diagnostics.list().some((d) => d.code === "mermaid-limit")).toBe(true);
  });

  it("marks oversized code blocks as plain instead of highlighting", () => {
    const big = "x".repeat(LIMITS.maxHighlightBlockChars + 1);
    const { messages, diagnostics } = normalize([
      { role: "unknown", blocks: [{ type: "code", lang: "js", code: big }] },
    ]);
    const code = messages[0].blocks[0] as CodeBlock;
    expect(code.highlight).toBe(false);
    expect(code.code.length).toBe(big.length);
    expect(diagnostics.list().some((d) => d.code === "highlight-skipped")).toBe(true);
  });

  it("caps formula rendering and preserves LaTeX source as fallback", () => {
    const blocks = Array.from({ length: LIMITS.maxMathFormulas + 1 }, (_, i) => ({
      type: "math" as const,
      tex: `x_${i}`,
    }));
    const { messages, diagnostics } = normalize([{ role: "unknown", blocks }]);
    const math = messages[0].blocks.filter((b): b is MathBlock => b.type === "math");
    expect(math).toHaveLength(LIMITS.maxMathFormulas + 1);
    expect(math[math.length - 1].fallback).toBe(true);
    expect(math[0].fallback).toBeUndefined();
    expect(diagnostics.list().some((d) => d.code === "math-fallback")).toBe(true);
  });

  it("clamps colspan/rowspan and aligns table cells", () => {
    const { messages } = normalize([
      {
        role: "unknown",
        blocks: [
          {
            type: "table",
            align: ["left", "center"],
            rows: [
              {
                header: true,
                cells: [
                  { header: true, align: "left", colspan: 999, blocks: [] },
                  { header: true, align: "bogus" as never, blocks: [] },
                ],
              },
              {
                header: false,
                cells: [
                  { header: false, align: "right", rowspan: 99999, blocks: [{ type: "paragraph", children: [{ type: "text", value: "a" }] }] },
                ],
              },
            ],
          },
        ],
      },
    ]);
    const table = messages[0].blocks[0];
    if (table.type !== "table") throw new Error("expected table");
    expect(table.rows[0].cells[0].colspan).toBe(LIMITS.maxColspan);
    expect(table.rows[0].cells[1].align).toBeNull();
    expect(table.rows[1].cells[0].rowspan).toBe(LIMITS.maxRowspan);
    expect(table.rows[1].cells[0].align).toBe("right");
  });

  it("flattens overly deep nesting into a plain paragraph", () => {
    let blocks: ParsedMessage["blocks"] = [
      { type: "paragraph", children: [{ type: "text", value: "deep leaf" }] },
    ];
    for (let i = 0; i < LIMITS.maxNestingDepth + 3; i += 1) {
      blocks = [{ type: "blockquote", blocks }];
    }
    const { messages, diagnostics } = normalize([{ role: "unknown", blocks }]);
    expect(JSON.stringify(messages).length).toBeLessThan(5000);
    expect(diagnostics.list().some((d) => d.code === "nesting-limit")).toBe(true);
    expect(JSON.stringify(messages)).toContain("deep leaf");
  });

  it("removes links with dangerous schemes but keeps their children", () => {
    const { messages, diagnostics } = normalize([
      {
        role: "unknown",
        blocks: [
          {
            type: "paragraph",
            children: [
              {
                type: "link",
                href: "javascript:alert(1)",
                children: [{ type: "strong", children: [{ type: "text", value: "label" }] }],
              },
            ],
          },
        ],
      },
    ]);
    const para = messages[0].blocks[0];
    if (para.type !== "paragraph") throw new Error("expected paragraph");
    expect(para.children.some((n) => n.type === "link")).toBe(false);
    expect(para.children[0].type).toBe("strong");
    expect(diagnostics.list().some((d) => d.code === "link-blocked")).toBe(true);
  });

  it("merges adjacent text nodes and trims paragraph edges", () => {
    const { messages } = normalize([
      {
        role: "unknown",
        blocks: [
          {
            type: "paragraph",
            children: [
              { type: "break" },
              { type: "text", value: "  hello " },
              { type: "text", value: "world  " },
              { type: "break" },
            ],
          },
        ],
      },
    ]);
    const para = messages[0].blocks[0];
    if (para.type !== "paragraph") throw new Error("expected paragraph");
    expect(para.children).toEqual([{ type: "text", value: "hello world" }]);
  });
});
