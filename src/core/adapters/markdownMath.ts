const DISPLAY_ENV_RE =
  /^[ \t]*\\begin\{(aligned|cases|[bpvVB]?matrix|equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?)\}/;

function transformMathSegment(segment: string): string {
  // Transport escaping affects delimiters independently of TeX row breaks.
  let text = segment.replace(
    /(?<!\\)(?<!\b[A-Za-z]:)(\\\\)(\[|\()([\s\S]{1,6000}?)\1(\]|\))/g,
    (raw, _slashes, open, body: string, close) => {
      if ((open === "[") !== (close === "]")) return raw;
      const normalized = body
        .replace(/\\\\(?=(?:begin|end|frac|sqrt|int|sum|mathrm|text|left|right)\b)/g, "\\")
        .replace(/\\\\\\\\(?=\s)/g, "\\\\");
      return "\\" + open + normalized + "\\" + close;
    },
  );
  text = text.replace(
    /(?<!\\)(?<!\b[A-Za-z]:)\\\[([\s\S]{0,6000}?)\\\]/g,
    (_match, body: string) => {
      const trimmed = body.trim();
      return trimmed ? `\n\n$$\n${trimmed}\n$$\n\n` : "";
    },
  );
  text = text.replace(
    /(?<!\\)(?<!\b[A-Za-z]:)\\\(([\s\S]{0,6000}?)\\\)/g,
    (_match, body: string) => {
      const trimmed = body.trim();
      return trimmed ? `$${trimmed}$` : "";
    },
  );
  text = text.replace(
    /^ {0,3}\$\$([^\n$]+)\$\$[ \t]*$/gm,
    (_raw, body: string) => "\n$$\n" + body.trim() + "\n$$\n",
  );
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
          if (line.includes("\\end{" + env + "}")) {
            out.push("$$", line, "$$");
            env = null;
            envBuffer = [];
          }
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
  if(text.includes("${")||text.includes("/$"))text=text.replace(/(?<!\\)\$(?=\{[\w.]+\})|(?<=\/)\$(?=[,.\s]|$)/g,"\\$");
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
    if (/^(?: {4}|\t)/.test(line) && (!segment.length || !segment.at(-1)?.trim())) {
      flushSegment();
      out.push(line);
      continue;
    }
    segment.push(line);
  }
  flushSegment();
  return out.join("\n");
}
