import { describe, expect, it } from "vitest";
import type { ConversionNotice } from "../../core/types";
import { csvToJson, jsonToCsv } from "./json-csv";
import { expectConversionErrorCode } from "./test-helpers";

describe("jsonToCsv", () => {
  it("converts a ten-million-character JSON string followed by a number", () => {
    const value = "a".repeat(10_000_000);
    const csv = jsonToCsv('[{"a":"' + value + '","b":1.10}]');
    expect(csv).toHaveLength(10_000_012);
    expect(csv).toBe("a,b\r\n" + value + ",1.10\r\n");
  });

  it("keeps the original JSON numeric tokens in CSV", () => {
    const json = String.raw`[{"id":9007199254740993,"rate":1.10,"exp":1e3,"n":-0,"text":"\"1.10\" 001"}]`;
    expect(jsonToCsv(json)).toBe('id,rate,exp,n,text\r\n9007199254740993,1.10,1e3,-0,"""1.10"" 001"\r\n');
  });

  it("builds a header row plus one row per object", () => {
    const json = JSON.stringify([
      { name: "Alice", age: 30 },
      { name: "Bob", age: 25 },
    ]);
    expect(jsonToCsv(json)).toBe("name,age\r\nAlice,30\r\nBob,25\r\n");
  });

  it("neutralizes a formula-trigger cell via the shared CSV guard", () => {
    const json = JSON.stringify([{ formula: "=SUM(A1)" }]);
    expect(jsonToCsv(json)).toBe("formula\r\n'=SUM(A1)\r\n");
  });

  it("renders null as an empty cell", () => {
    const json = JSON.stringify([{ note: null }]);
    expect(jsonToCsv(json)).toBe("note\r\n\r\n");
  });

  it("throws unsupported-conversion for a non-array top-level value", () => {
    expectConversionErrorCode(() => jsonToCsv(JSON.stringify({ a: 1 })), "unsupported-conversion");
  });

  it("throws unsupported-conversion for a nested object value, with an explicit detail", () => {
    let caught: unknown;
    try {
      jsonToCsv(JSON.stringify([{ a: { b: 1 } }]));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toContain("nested");
  });

  it("throws corrupted-file for malformed JSON", () => {
    expectConversionErrorCode(() => jsonToCsv("[not json"), "corrupted-file");
  });
});

describe("csvToJson", () => {
  it("parses a comma-delimited CSV into an array of objects", () => {
    const csv = "name,age\r\nAlice,30\r\nBob,25\r\n";
    expect(JSON.parse(csvToJson(csv))).toEqual([
      { name: "Alice", age: "30" },
      { name: "Bob", age: "25" },
    ]);
  });

  it("auto-detects a semicolon delimiter", () => {
    const csv = "name;age\r\nAlice;30\r\n";
    expect(JSON.parse(csvToJson(csv))).toEqual([{ name: "Alice", age: "30" }]);
  });

  it("handles a quoted cell containing the delimiter", () => {
    const csv = 'name,note\r\nAlice,"hello, world"\r\n';
    expect(JSON.parse(csvToJson(csv))).toEqual([{ name: "Alice", note: "hello, world" }]);
  });

  it("returns an empty array for a header-only CSV", () => {
    expect(JSON.parse(csvToJson("name,age\r\n"))).toEqual([]);
  });
});

describe("json-csv round trip", () => {
  it("keeps an empty delimited header field in place across a CSV to JSON round trip", () => {
    const notices = new Set<ConversionNotice>();
    const json = csvToJson("Nom,,Ville\r\nAlice,,Paris\r\n", notices);
    expect(JSON.parse(json)).toEqual([{ Nom: "Alice", column_2: "", Ville: "Paris" }]);
    expect([...notices]).toEqual(["columns-added"]);
    expect(jsonToCsv(json)).toBe("Nom,column_2,Ville\r\nAlice,,Paris\r\n");
  });

  it("keeps a semicolon inside a single JSON column on CSV reimport", () => {
    const rows = [{ Note: "Paris; Lyon" }];
    expect(JSON.parse(csvToJson(jsonToCsv(JSON.stringify(rows))))).toEqual(rows);
  });

  it("csvToJson(jsonToCsv(x)) reproduces the original flat rows", () => {
    const original = [
      { name: "Alice", age: "30" },
      { name: "Bob", age: "25" },
    ];
    const roundTripped: unknown = JSON.parse(csvToJson(jsonToCsv(JSON.stringify(original))));
    expect(roundTripped).toEqual(original);
  });
});
