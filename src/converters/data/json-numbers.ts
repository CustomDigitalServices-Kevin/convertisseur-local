import { ConversionError } from "../../core/types";

// Input is already valid JSON. Skip quoted strings iteratively so large cells
// never build up a regular expression backtracking stack.
function replaceNumbers(text: string, replace: (token: string) => string): string {
  const token = /"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let result = "";
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(text)) !== null) {
    if (match[0] === '"') {
      let end = token.lastIndex;
      while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      token.lastIndex = end + 1;
      continue;
    }
    result += text.slice(start, match.index) + replace(match[0]);
    start = token.lastIndex;
  }
  return result + text.slice(start);
}

export class JsonNumber {
  constructor(readonly source: string) {}
}

export function parseJson(text: string, number: (source: string) => unknown, nullArrayItem: string | null = null): unknown {
  try {
    // Validate before rewriting so malformed numbers cannot become valid indices.
    JSON.parse(text);
    const sources: string[] = [];
    const indexed = replaceNumbers(text, (token) => String(sources.push(token) - 1));
    return JSON.parse(indexed, function (this: unknown, _key, value: unknown): unknown {
      if (value === null && Array.isArray(this)) return nullArrayItem;
      if (typeof value !== "number") return value;
      const source = sources[value];
      if (source === undefined) throw new Error("Missing JSON number");
      return number(source);
    });
  } catch (error) {
    throw new ConversionError("corrupted-file", "JSON parse failed: " + String(error));
  }
}

export function stringifyJson(value: unknown): string {
  const sources: string[] = [];
  const indexed = JSON.stringify(value, (_key, item: unknown): unknown => {
    if (item instanceof JsonNumber) return sources.push(item.source) - 1;
    if (typeof item === "bigint") return sources.push(String(item)) - 1;
    if (typeof item === "number" && Number.isFinite(item)) return sources.push(String(item)) - 1;
    return item;
  }, 2);
  return replaceNumbers(indexed, (token) => sources[Number(token)] ?? token);
}
