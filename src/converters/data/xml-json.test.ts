import { describe, expect, it } from "vitest";
import { jsonToXml, xmlToJson } from "./xml-json";
import { expectConversionErrorCode } from "./test-helpers";

describe("xmlToJson", () => {
  it("converts signed and incomplete XML decimals to JSON numbers", () => {
    const json = xmlToJson("<data><n>+12.0</n><n>.5</n><n>12.</n></data>");
    expect(JSON.parse(json)).toEqual({ data: { n: [12, 0.5, 12] } });
  });

  it("keeps XML measurements numeric with their original decimal and exponent spelling", () => {
    const json = xmlToJson("<data><row>12.0</row><row>1e-06</row><row>0.000001</row></data>");
    expect(JSON.parse(json)).toEqual({ data: { row: [12, 0.000001, 0.000001] } });
    expect(json).toContain("12.0,");
    expect(json).toContain("1e-06,");
    expect(json).toContain("0.000001\n");
  });

  it("keeps signed hexadecimal XML identifiers as text", () => {
    expect(JSON.parse(xmlToJson("<id>+0x20000000000001</id>"))).toEqual({ id: "+0x20000000000001" });
    expect(JSON.parse(xmlToJson("<id>-0x20000000000001</id>"))).toEqual({ id: "-0x20000000000001" });
  });

  it("keeps large and zero-padded XML identifiers as text", () => {
    const xml = "<root><id>9007199254740993</id><code>0012</code><size>42</size><rate>1.10</rate></root>";
    const json = xmlToJson(xml);
    expect(JSON.parse(json)).toEqual({
      root: { id: "9007199254740993", code: "0012", size: 42, rate: 1.1 },
    });
    expect(json).toContain('"rate": 1.10');
  });

  it("preserves attributes with the @_ prefix and text nodes", () => {
    const xml = '<root id="5"><child active="true">hello</child></root>';
    const result = JSON.parse(xmlToJson(xml)) as {
      root: { child: { "@_active": string; "#text": string }; "@_id": string };
    };
    expect(result.root["@_id"]).toBe("5");
    expect(result.root.child["@_active"]).toBe("true");
    expect(result.root.child["#text"]).toBe("hello");
  });

  it("turns repeated sibling tags into an array", () => {
    const xml = "<root><item>a</item><item>b</item></root>";
    const result = JSON.parse(xmlToJson(xml)) as { root: { item: string[] } };
    expect(result.root.item).toEqual(["a", "b"]);
  });

  it("throws corrupted-file for malformed XML (unclosed tag)", () => {
    expectConversionErrorCode(() => xmlToJson("<root><child></root>"), "corrupted-file");
  });
});

describe("jsonToXml", () => {
  it("ignores empty arrays when counting XML roots", () => {
    const xml = jsonToXml('{"invoice":{"number":"A1"},"errors":[]}');
    expect(JSON.parse(xmlToJson(xml))).toEqual({ invoice: { number: "A1" } });
  });

  it("round-trips an XML name containing a supplementary Unicode character", () => {
    const xml = jsonToXml('{"Contacts":{"𠮷田":"Alice"}}');
    expect(xml).toContain("<𠮷田>Alice</𠮷田>");
    expect(JSON.parse(xmlToJson(xml))).toEqual({ Contacts: { "𠮷田": "Alice" } });
  });

  it("rejects undeclared XML prefixes in spreadsheet headers", () => {
    const rows = '[{"dc:title":"Book","dc:creator":"Alice"}]';
    expectConversionErrorCode(() => jsonToXml(rows), "undeclared-xml-prefix");
    const declared = jsonToXml('{"root":{"@_xmlns:dc":"urn:dc","dc:title":"Book"}}');
    expect(declared).toContain('xmlns:dc="urn:dc"');
    expect(declared).toContain("<dc:title>Book</dc:title>");
  });

  it("rejects a page break that cannot be written in XML text", () => {
    expectConversionErrorCode(() => jsonToXml('{"text":"Page 1\\fPage 2"}'), "invalid-xml-character");
    expectConversionErrorCode(() => jsonToXml('{"root":{"@_note":"a\\fb"}}'), "invalid-xml-character");
  });

  it("keeps missing readings in their original positions in XML arrays", () => {
    const xml = jsonToXml("[12.0,null,24.0]");
    expect(JSON.parse(xmlToJson(xml))).toEqual({ root: { item: [12, "", 24] } });
    expect(xml).toMatch(/<item>12\.0<\/item>\s*<item><\/item>\s*<item>24\.0<\/item>/);
    const nested = jsonToXml('{"root":{"reading":[12.0,null,24.0]}}');
    expect(JSON.parse(xmlToJson(nested))).toEqual({ root: { reading: [12, "", 24] } });
    expect(nested).toMatch(/<reading>12\.0<\/reading>\s*<reading><\/reading>\s*<reading>24\.0<\/reading>/);
  });

  it("rejects multiple XML roots even when one is self-closing", () => {
    expectConversionErrorCode(() => jsonToXml('{"Name":"README.md","LinkType":null}'), "invalid-xml-output");
    expectConversionErrorCode(() => jsonToXml('{"LinkType":null,"Name":"README.md"}'), "invalid-xml-output");
  });

  it("rejects spreadsheet headers ending in a colon as invalid XML qualified names", () => {
    expectConversionErrorCode(() => jsonToXml('[{"Nom:":"Alice","Ville:":"Paris"}]'), "invalid-xml-output");
  });

  it("rejects spreadsheet headers that would produce invalid XML tags", () => {
    expectConversionErrorCode(() => jsonToXml('[{"Nom complet":"Alice Martin"}]'), "invalid-xml-output");
  });

  it("rejects JSON objects that would produce multiple XML roots", () => {
    expectConversionErrorCode(() => jsonToXml('{"name":"demo","version":"1.0.0"}'), "invalid-xml-output");
  });

  it("uses named elements for numbers in a top-level JSON array", () => {
    const xml = jsonToXml("[1.10,9007199254740993]");
    expect(xml).toContain("<item>1.10</item>");
    expect(JSON.parse(xmlToJson(xml))).toEqual({ root: { item: [1.1, "9007199254740993"] } });
  });

  it("wraps a top-level JSON number in a valid XML root without rounding", () => {
    const xml = jsonToXml("1.10");
    expect(xml.trim()).toBe("<root>1.10</root>");
    expect(xmlToJson(xml)).toContain('"root": 1.10');
    expect(JSON.parse(xmlToJson(xml))).toEqual({ root: 1.1 });
  });

  it("writes exact JSON numbers to XML", () => {
    const xml = jsonToXml('{"root":{"id":9007199254740993,"rate":1.10,"code":"0012"}}');
    expect(xml).toContain("<id>9007199254740993</id>");
    expect(xml).toContain("<rate>1.10</rate>");
    expect(xml).toContain("<code>0012</code>");
  });

  it("round-trips attributes and text through xmlToJson", () => {
    const xml = '<root id="5"><child active="true">hello</child></root>';
    const rebuilt = jsonToXml(xmlToJson(xml));
    const reparsed = JSON.parse(xmlToJson(rebuilt)) as {
      root: { child: { "@_active": string; "#text": string }; "@_id": string };
    };
    expect(reparsed.root["@_id"]).toBe("5");
    expect(reparsed.root.child["@_active"]).toBe("true");
    expect(reparsed.root.child["#text"]).toBe("hello");
  });

  it("throws corrupted-file for malformed JSON input", () => {
    expectConversionErrorCode(() => jsonToXml("{not valid json"), "corrupted-file");
  });
});
