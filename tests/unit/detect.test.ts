import { describe, expect, it } from "vitest";
import { detectFormat, hasMarkdownSignals } from "../../src/core/detect";

const plain = (text: string, html = "") => detectFormat({ html, text });

describe("detectFormat", () => {
  it("detects ChatGPT clipboard HTML before plain text", () => {
    const result = plain(
      "hello",
      '<div data-message-author-role="assistant"><div class="markdown prose"><p>Hi</p></div></div>',
    );
    expect(result.format).toBe("html-chatgpt");
    expect(result.adapter).toBe("chatgpt-html");
  });

  it("detects generic structured HTML", () => {
    const result = plain("fallback", "<p>Hello <strong>world</strong></p>");
    expect(result.format).toBe("html-generic");
    expect(result.adapter).toBe("generic-html");
  });

  it("prefers plain text over non-substantive inline HTML", () => {
    const result = plain("# Heading\n\n- item\n", "<b>bold</b>");
    expect(result.format).toBe("markdown");
    expect(result.adapter).toBe("markdown");
  });

  it("detects explicit plain dialogue role labels", () => {
    const result = plain("你说：你好\n\nChatGPT 说：你好！");
    expect(result.format).toBe("plain");
    expect(result.adapter).toBe("plain-dialogue");
  });

  it("detects Markdown signals", () => {
    expect(plain("## Title\n\nSome text").format).toBe("markdown");
    expect(plain("```ts\nconst a = 1;\n```").format).toBe("markdown");
    expect(plain("Inline $x^2$ math").format).toBe("markdown");
    expect(plain("| a | b |\n| --- | --- |\n| 1 | 2 |").format).toBe("markdown");
  });

  it("falls back to plain text without signals", () => {
    const result = plain("Just a short sentence.\nAnother line.");
    expect(result.format).toBe("plain");
    expect(result.adapter).toBe("plain-text");
  });

  it("handles empty input", () => {
    expect(plain("", "")).toMatchObject({ format: "plain", adapter: "plain-text" });
  });

  it("handles HTML-only clipboard with media content", () => {
    const result = plain("", '<img src="https://example.com/a.png">');
    expect(result.format).toBe("html-generic");
  });

  it("ignores comments and head-only HTML when deciding substance", () => {
    const result = plain("hello world", "<head><title>x</title></head><!-- <p>comment</p> -->");
    expect(result.format).toBe("plain");
    expect(result.adapter).toBe("plain-text");
  });

  it("ignores zero-width characters when detecting", () => {
    expect(plain("#\u200bTitle\n\nbody").format).toBe("plain");
  });
});

describe("hasMarkdownSignals", () => {
  it.each([
    ["fenced code", "```js\nx\n```"],
    ["heading", "# Title"],
    ["unordered list", "- one"],
    ["ordered list", "1. one"],
    ["blockquote", "> quote"],
    ["display math", "$$\nx\n$$"],
    ["emphasis", "**bold**"],
    ["link", "[a](https://example.com)"],
    ["inline code", "`code`"],
    ["rule", "---"],
  ])("detects %s", (_name, text) => {
    expect(hasMarkdownSignals(text)).toBe(true);
  });

  it("does not trigger on ordinary prose", () => {
    expect(hasMarkdownSignals("Hello world, this is plain prose with a-b and 1.5 numbers.")).toBe(
      false,
    );
  });

  it("does not trigger on role dialogue markers alone", () => {
    expect(hasMarkdownSignals("你说：你好\nChatGPT 说：你好")).toBe(false);
  });
});
