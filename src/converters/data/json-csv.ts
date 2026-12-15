import { formatCsvCell, parseCsv, stringifyCsvRow } from "../office/csv";
import { JsonNumber, parseJson } from "./json-numbers";
import { rowsToJson } from "../shared/tabular-json";
import type { ConversionNotice } from "../../core/types";
import { ConversionError } from "../../core/types";

// JSON <-> flat CSV. CSV encoding reuses office/csv.ts's formatCsvCell, which
// already implements RFC 4180 quoting plus the OWASP CSV-injection guard
// (apostrophe prefix applied before quoting -- see that file's header
// comment). That guard is security-sensitive, so this module imports it
// rather than duplicating it, to keep a single source of truth.

/** A JSON value this converter can put in a CSV cell without losing information. */
type FlatCsvValue = string | JsonNumber | boolean | null;
type FlatCsvRow = Record<string, FlatCsvValue>;

function isFlatCsvValue(value: unknown): value is FlatCsvValue {
  return (
    value === null || typeof value === "string" || value instanceof JsonNumber || typeof value === "boolean"
  );
}

function isFlatCsvRow(value: unknown): value is FlatCsvRow {
  if (typeof value !== "object" || value === null || Array.isArray(value) || value instanceof JsonNumber) return false;
  return Object.values(value).every(isFlatCsvValue);
}

function csvCell(value: FlatCsvValue): string {
  // Only validated numeric literals may have an unguarded leading minus.
  if (value instanceof JsonNumber) return value.source;
  return formatCsvCell(value === null ? "" : String(value));
}

export function jsonToCsv(text: string): string {
  const parsed = parseJson(text, (source) => new JsonNumber(source));

  if (!Array.isArray(parsed)) {
    throw new ConversionError(
      "unsupported-conversion",
      "JSON to CSV requires a top-level array of flat objects",
    );
  }
  const items: unknown[] = parsed;

  const rows: FlatCsvRow[] = [];
  for (const item of items) {
    if (!isFlatCsvRow(item)) {
      throw new ConversionError(
        "unsupported-conversion",
        "JSON to CSV only supports flat objects with string/number/boolean/null values; " +
          "nested objects or arrays are not flattened automatically",
      );
    }
    rows.push(item);
  }

  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const lines = rows.map((row) =>
    columns.map((col) => csvCell(Object.hasOwn(row, col) ? row[col] ?? null : null)).join(","),
  );
  return [stringifyCsvRow(columns), ...lines].join("\r\n") + "\r\n";
}

export function csvToJson(text: string, notices = new Set<ConversionNotice>()): string {
  return rowsToJson(parseCsv(text).rows, notices);
}
