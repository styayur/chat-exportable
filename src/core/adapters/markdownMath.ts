const DISPLAY_ENV_RE =
  /^[ \t]*\\begin\{(equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?)\}/;

function transformMathSegment(segment: string): string {
  let text = segment;
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_match, body: string) => {
    const trimmed = body.trim();
    return trimmed ? `\n\n$$\n${trimmed}\n$$\n\n` : "";
  });
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_match, body: string) => {
    const trimmed = body.trim();
    return trimmed ? `$${trimmed}$` : "";
  });
  text = escapeCurrencyPairs(text);

  const lines = text.split("\n");
  const out: string[] = [];
  let inDoubleDollar = false;
  let env: string | null = null;
  let envBuffer: string[] = [];

  for (const line of lines) {
    const dollarMatches = line.match(/(?<!\\)\$\$/g);
    if (!env) {
      if (!inDoubleDollar) {
        const begin = DISPLAY_ENV_RE.exec(line);
        if (begin) {
          env = begin[1];
          envBuffer = [line];
          continue;
        }
      }
      out.push(line);
      if (dollarMatches && dollarMatches.length % 2 === 1) {
        inDoubleDollar = !inDoubleDollar;
      }
      continue;
    }
    envBuffer.push(line);
    if (new RegExp(`\\\\end\\{${env.replace("*", "\\*")}\\}`).test(line)) {
      out.push("$$");
      out.push(...envBuffer);
      out.push("$$");
      env = null;
      envBuffer = [];
    }
  }
  if (env) out.push(...envBuffer);
  return out.join("\n");
}

function escapeCurrencyPairs(text: string): string {
  // "$5 to $10" is a price range, not inline math. Keep both dollars literal.
  return text.replace(
    /(?<!\\)\$(?=\d[\d,.]*(?:\s|[A-Za-z]))([^$\n]*?)(?<!\\)\$(?=\d)/g,
    (_match, inner: string) => `\\$${inner}\\$`,
  );
}

export function preprocessMarkdownMath(source: string): string {
  const normalized = source.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const out: string[] = [];
  let segment: string[] = [];
  let fence: { char: string; length: number } | null = null;

  const flushSegment = (): void => {
    if (!segment.length) return;
    const joined = segment.join("\n");
    const parts = joined.split(/(`+[^`\n]*?`+)/g);
    const transformed = parts
      .map((part, index) => (index % 2 === 0 ? transformMathSegment(part) : part))
      .join("");
    out.push(transformed);
    segment = [];
  };

  for (const line of lines) {
    const match = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      out.push(line);
      if (
        match &&
        match[1][0] === fence.char &&
        match[1].length >= fence.length &&
        line.slice(match[0].length).trim() === ""
      ) {
        fence = null;
      }
      continue;
    }
    if (match) {
      flushSegment();
      fence = { char: match[1][0], length: match[1].length };
      out.push(line);
      continue;
    }
    segment.push(line);
  }
  flushSegment();
  return out.join("\n");
}
