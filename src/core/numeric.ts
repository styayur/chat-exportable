export interface Quantity {
  raw: string;
  value: number;
  precision: number;
  unit: string;
  approximate: boolean;
  operator: string;
  exponent?: number;
  relation?: "range" | "error" | "ratio" | "trend";
  second?: number;
}

const superscript = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const digits = "零一二三四五六七八九";
const scale = new Map(Object.entries({ 十: 10, 百: 100, 千: 1000, 万: 1e4, 亿: 1e8 }));
function han(source: string) {
  let total = 0,
    section = 0,
    digit = 0,
    previous = 10000;
  for (const ch of source) {
    const factor = scale.get(ch);
    if (!factor) {
      digit = digit * 10 + digits.indexOf(ch);
    } else if (factor < 10000) {
      if (factor >= previous) return NaN;
      section += (digit || 1) * factor;
      digit = 0;
      previous = factor;
    } else {
      total += (section + digit) * factor;
      section = digit = 0;
      previous = 10000;
    }
  }
  return total + section + digit;
}
const atom =
  /^([+−-]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+|[零〇一二两三四五六七八九十百千万亿]+(?:点[零一二三四五六七八九]+)?)(?:(?:[eE]|[×x]\s*10\^)([+\-−]?\d+)|×\s*10([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+))?\s*(万亿|千万|百万|十万|亿|万|千)?\s*(%|％|‰|°C|℃|°|[a-zA-Zµμ]{1,10}(?:[²³]|\/[a-zA-Z]+)?|人次|人|元|美元|次|项|个|条|分|秒|小时|天|吨|米|倍|件|户|辆|份|例|个百分点)?$/;
const magnitudes = new Map(
  Object.entries({ 千: 1e3, 万: 1e4, 十万: 1e5, 百万: 1e6, 千万: 1e7, 亿: 1e8, 万亿: 1e12 }),
);
function scalar(s: string) {
  const m = atom.exec(s.trim());
  if (!m) return;
  const number = m[2].replaceAll(",", "").replaceAll("两", "二").replaceAll("〇", "零");
  const [integer, decimal = ""] = number.split(/[点.]/);
  const mantissa = /^\d*$/.test(integer)
    ? Number(number)
    : han(integer) + Number("0." + Array.from(decimal, (c) => digits.indexOf(c)).join(""));
  const exponent = Number(
    (m[3] ?? m[4] ?? "0")
      .replace(/[⁻−]/g, "-")
      .replace("⁺", "+")
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String(superscript.indexOf(c))),
  );
  const value =
    (exponent === 0 ? mantissa : Number(mantissa + "e" + exponent)) *
    (magnitudes.get(m[5]) ?? 1) *
    (m[1] && m[1] !== "+" ? -1 : 1);
  if (!Number.isFinite(value) || (!value && mantissa) || m[6] === "e") return;
  return {
    value,
    precision: decimal.length,
    unit: m[6] ?? "",
    ...(m[3] || m[4] ? { exponent } : {}),
  };
}
export function parseQuantity(raw: string): Quantity | undefined {
  if (!raw || raw.length > 128) return;
  const text = raw.trim();
  if (!/^[+−\d.≈~<>≤≥约大零〇一二两三四五六七八九十百千万亿-]/.test(text)) return;
  if (/^\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(text)) return;
  const operator = /^(?:大约|约为|约|≈|~|≥|≤|>=|<=|>|<)/.exec(text)?.[0] ?? "";
  const body = text.slice(operator.length).trim();
  if (/^百分之/.test(body)) {
    const percent = scalar(body.slice(3));
    if (percent && !percent.unit)
      return { ...percent, raw, unit: "%", operator, approximate: /约|≈|~/.test(operator) };
    return;
  }
  const direct = scalar(body);
  const pair = direct
    ? null
    : /^(.+?)\s*(±|→|->|至|–|—|~|\/|(?<=\d)-)\s*([+−-]?\s*[\d.零一二三四五六七八九十].*)$/.exec(
        body,
      );
  const first = direct ?? (pair ? scalar(pair[1]) : undefined);
  if (!first) return;
  const result: Quantity = { ...first, raw, operator, approximate: /约|≈|~/.test(operator) };
  if (pair) {
    const end = scalar(pair[3]);
    if (!end || (first.unit && end.unit && first.unit !== end.unit)) return;
    result.unit ||= end.unit;
    result.second = end.value;
    result.relation =
      pair[2] === "±"
        ? "error"
        : pair[2] === "/"
          ? "ratio"
          : /→|->/.test(pair[2])
            ? "trend"
            : "range";
  }
  return result;
}

export function metricHeading(s: string) {
  // A bare integer, year or dotted section number needs corroborating evidence.
  return !!parseQuantity(s) && !/^(?:\d+(?:\.\d+)?|[零一二三四五六七八九十百]+)$/.test(s);
}
export function metricLine(line: string) {
  if (line.length > 196) return;
  const pair = /^(.{1,72}?)[：:]\s*(.+)$/.exec(line);
  if (pair) {
    const quantity = parseQuantity(pair[2]);
    if (quantity) return { label: pair[1].trim(), quantity };
  }
  const prefix = /^(\S+[%％‰])\s*(.{1,64})$/.exec(line);
  if (prefix) {
    const quantity = parseQuantity(prefix[1]);
    if (quantity) return { label: prefix[2].trim(), quantity };
  }
}

// Weak labels identify an entity, never a URL or a particular publication.
export function sourceLabel(text: string) {
  if (
    !text ||
    text.length > 80 ||
    !/^[\p{L}][\p{L}\p{M}\d .&'’()-]*(?:\s*\+\s*\d{1,3})?$/u.test(text)
  )
    return false;
  return (
    (/\+\s*[1-9]\d{0,2}$/.test(text) && (text.match(/\p{L}/gu)?.length ?? 0) >= 3) ||
    /(?:统计局|研究院|出版社|日报|周刊|通讯社|科学院|大学学报|新聞|通信社| (?:Academic|Press|Journal|News|Institute|University|Research|Times|Gazette|Review|Presse|Universität))$/i.test(
      text,
    )
  );
}
export function complementary(a: string, b: string) {
  const keys = (s: string) =>
    /^(真|假|正确|错误|成功|失败|已|未|true |false |valid |invalid |accepted |rejected )(.+)$/i.exec(
      s.trim().toLowerCase(),
    );
  const x = keys(a),
    y = keys(b);
  return (
    !!x &&
    !!y &&
    x[2] === y[2] &&
    [
      ["真", "假"],
      ["正确", "错误"],
      ["成功", "失败"],
      ["已", "未"],
      ["true ", "false "],
      ["valid ", "invalid "],
      ["accepted ", "rejected "],
    ].some((pair) => x[1] !== y[1] && pair.includes(x[1]) && pair.includes(y[1]))
  );
}
