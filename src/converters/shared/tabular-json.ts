import type { ConversionNotice } from "../../core/types";

export function rowsToJson(rows: readonly (readonly string[])[], notices: Set<ConversionNotice>): string {
  const [header, ...data] = rows;
  if (header === undefined) return "[]";
  const indices = new Set(header.keys());
  if (header.includes("")) notices.add("columns-added");
  for (const row of data) {
    for (let index = header.length; index < row.length; index += 1) {
      if (row[index] !== "") {
        indices.add(index);
        notices.add("columns-added");
      }
    }
  }

  // Reserve explicit names first, including suffixes that appear later.
  const reserved = new Set(header);
  const nextSuffix = new Map<string, number>();
  const columns = [...indices].sort((a, b) => a - b).map((index) => {
    const name = header[index];
    const base = name || `column_${String(index + 1)}`;
    let suffix = nextSuffix.get(base) ?? 2;
    let key = base;
    if (nextSuffix.has(base) || (!name && reserved.has(base))) {
      do {
        key = `${base}_${String(suffix++)}`;
      } while (reserved.has(key));
      notices.add("columns-renamed");
    }
    if (name) nextSuffix.set(base, suffix);
    reserved.add(key);
    return { key, index };
  });
  const records = data.map((row) => Object.fromEntries(columns.map(({ key, index }) => [key, row[index] ?? ""])));
  return JSON.stringify(records, null, 2);
}
