import { describe, expect, it } from "vitest";
import type { ConversionRequest } from "../../core/types";
import { ConversionError } from "../../core/types";
import { dataModule } from "./module";

function textData(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer;
}

function baseRequest(overrides: Partial<ConversionRequest>): ConversionRequest {
  return {
    jobId: "job-1",
    sourceFormat: "yaml",
    targetFormat: "json",
    data: textData("a: 1\n"),
    fileName: "input.yaml",
    options: {},
    ...overrides,
  };
}

describe("dataModule.convert", () => {
  it("keeps semicolon-separated recipients in a single CSV column", async () => {
    const data = textData("Destinataires\r\nalice@example.fr;bob@example.fr\r\n");
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Destinataires: "alice@example.fr;bob@example.fr" },
    ]);
    expect(result.notices).toEqual([]);
  });

  it("adds an extra quoted field using the default comma after a single CSV header", async () => {
    const data = textData('Nom\n"Alice","Paris"');
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Nom: "Alice", column_2: "Paris" },
    ]);
    expect(result.notices).toEqual(["columns-added"]);
  });

  it("reports a populated CSV column with a blank header", async () => {
    const data = textData("Nom,\nAlice,Paris");
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Nom: "Alice", column_2: "Paris" },
    ]);
    expect(result.notices).toEqual(["columns-added"]);
  });

  it("preserves both C1 controls and Thai characters in ISO-8859-11 XML", async () => {
    const xml = '<?xml version="1.0" encoding="ISO-8859-11"?><root>A\x85B\xa1</root>';
    const data = Uint8Array.from(xml, (char) => char.charCodeAt(0)).buffer;
    const result = await dataModule.convert(baseRequest({ sourceFormat: "xml", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toMatchObject({ root: "A\u0085Bก" });
  });

  it("preserves both C1 controls and Turkish characters in ISO-8859-9 XML", async () => {
    const xml = '<?xml version="1.0" encoding="ISO-8859-9"?><root>A\x85B\xd0\xfd</root>';
    const data = Uint8Array.from(xml, (char) => char.charCodeAt(0)).buffer;
    const result = await dataModule.convert(baseRequest({ sourceFormat: "xml", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toMatchObject({ root: "A\u0085BĞı" });
  });

  it("declares UTF-8 when rebuilding XML with a legacy encoding declaration", async () => {
    const data = textData('{"?xml":{"@_version":"1.0","@_encoding":"windows-1252"},"root":"café"}');
    const result = await dataModule.convert(
      baseRequest({ sourceFormat: "json", targetFormat: "xml", data }), () => undefined,
    );
    const [file] = result.files;
    if (file === undefined) throw new Error("Missing XML output");
    expect(new TextDecoder().decode(file.data)).toContain('encoding="UTF-8"');
    const roundTrip = await dataModule.convert(
      baseRequest({ sourceFormat: "xml", data: file.data }), () => undefined,
    );
    expect(JSON.parse(new TextDecoder().decode(roundTrip.files[0]?.data))).toMatchObject({ root: "café" });
  });

  it("uses a first-line semicolon with multiline headers and reports both column changes", async () => {
    const data = textData('Code;"Nom\ncomplet";"Nom\ncomplet"\nA;Alice;Martin;Paris');
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Code: "A", "Nom\ncomplet": "Alice", "Nom\ncomplet_2": "Martin", column_4: "Paris" },
    ]);
    expect(result.notices).toEqual(["columns-added", "columns-renamed"]);
  });

  it("preserves ISO-8859-1 control bytes in XML instead of Windows punctuation", async () => {
    const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><root>A\x85B</root>';
    const data = Uint8Array.from(xml, (char) => char.charCodeAt(0)).buffer;
    const result = await dataModule.convert(baseRequest({ sourceFormat: "xml", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toMatchObject({ root: "A\u0085B" });
  });

  it.each([
    ["yaml", "json", "name: Alice"],
    ["json", "yaml", '{"a":1}'],
  ] as const)("reports a UTF-8 error for BOM-less UTF-16 %s", async (sourceFormat, targetFormat, text) => {
    for (const littleEndian of [true, false]) {
      const data = new ArrayBuffer(text.length * 2);
      const view = new DataView(data);
      for (let i = 0; i < text.length; i += 1) view.setUint16(i * 2, text.charCodeAt(i), littleEndian);
      await expect(dataModule.convert(baseRequest({ sourceFormat, targetFormat, data }), () => undefined))
        .rejects.toMatchObject({ code: "invalid-utf8" });
    }
  });

  it("keeps duplicate headers distinct from explicit and generated names", async () => {
    const data = textData("Nom,Nom,Nom_2,,column_4,__proto__\nAlice,Martin,A,B,C,D");
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Nom: "Alice", Nom_3: "Martin", Nom_2: "A", column_4_2: "B", column_4: "C", ["__proto__"]: "D" },
    ]);
    expect(result.notices).toEqual(["columns-added", "columns-renamed"]);
  });

  it("adds columns up to the last nonempty extra CSV field", async () => {
    const data = textData("Name,City\nAlice,Paris,,\nBob,Lyon,France,,");
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Name: "Alice", City: "Paris", column_3: "" },
      { Name: "Bob", City: "Lyon", column_3: "France" },
    ]);
    expect(result.notices).toEqual(["columns-added"]);
  });

  it("skips empty extra fields without shifting or overwriting named columns", async () => {
    const data = textData("column_3\nAlice,,Paris,\nBob,,Lyon,");
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { column_3: "Alice", column_3_2: "Paris" },
      { column_3: "Bob", column_3_2: "Lyon" },
    ]);
    expect(result.notices).toEqual(["columns-added", "columns-renamed"]);
  });

  it("decodes Windows CSV accents and reports the fallback", async () => {
    const data = new Uint8Array([65, 10, 99, 97, 102, 233]).buffer;
    const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
    expect(new TextDecoder().decode(result.files[0]?.data)).toContain("café");
    expect(result.notices).toEqual(["windows-1252"]);
  });

  it("honors both UTF-16 byte orders for CSV", async () => {
    for (const bytes of [[255, 254, 65, 0, 10, 0, 233, 0], [254, 255, 0, 65, 0, 10, 0, 233]]) {
      const data = new Uint8Array(bytes).buffer;
      const result = await dataModule.convert(baseRequest({ sourceFormat: "csv", data }), () => undefined);
      expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([{ A: "é" }]);
      expect(result.notices ?? []).toEqual([]);
    }
  });

  it("respects the encoding declared by XML", async () => {
    const xml = '<?xml version="1.0" encoding="windows-1252"?><root>café</root>';
    const data = Uint8Array.from(xml, (char) => char.charCodeAt(0)).buffer;
    const result = await dataModule.convert(baseRequest({ sourceFormat: "xml", data }), () => undefined);
    expect(new TextDecoder().decode(result.files[0]?.data)).toContain("café");
  });

  it("rejects non-UTF-8 JSON and YAML without substitution", async () => {
    const data = new Uint8Array([34, 233, 34]).buffer;
    for (const pair of [{ sourceFormat: "json", targetFormat: "yaml" }, { sourceFormat: "yaml", targetFormat: "json" }] as const) {
      await expect(dataModule.convert(baseRequest({ ...pair, data }), () => undefined))
        .rejects.toMatchObject({ code: "invalid-utf8" });
    }
  });

  it("yaml -> json is fidelity 'high' and names the output file input.json", async () => {
    const result = await dataModule.convert(baseRequest({}), () => undefined);
    expect(result.fidelity).toBe("high");
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.name).toBe("input.json");
    expect(result.files[0]?.mimeType).toBe("application/json");
  });

  it("json -> yaml", async () => {
    const result = await dataModule.convert(
      baseRequest({
        sourceFormat: "json",
        targetFormat: "yaml",
        data: textData('{"a":1}'),
        fileName: "input.json",
      }),
      () => undefined,
    );
    expect(result.files[0]?.name).toBe("input.yaml");
  });

  it("xml -> json", async () => {
    const result = await dataModule.convert(
      baseRequest({
        sourceFormat: "xml",
        targetFormat: "json",
        data: textData("<root>1</root>"),
        fileName: "input.xml",
      }),
      () => undefined,
    );
    expect(result.files[0]?.name).toBe("input.json");
  });

  it("json -> xml", async () => {
    const result = await dataModule.convert(
      baseRequest({
        sourceFormat: "json",
        targetFormat: "xml",
        data: textData('{"root":"1"}'),
        fileName: "input.json",
      }),
      () => undefined,
    );
    expect(result.files[0]?.name).toBe("input.xml");
  });

  it("json -> csv", async () => {
    const result = await dataModule.convert(
      baseRequest({
        sourceFormat: "json",
        targetFormat: "csv",
        data: textData('[{"a":1}]'),
        fileName: "input.json",
      }),
      () => undefined,
    );
    expect(result.files[0]?.name).toBe("input.csv");
  });

  it("csv -> json", async () => {
    const result = await dataModule.convert(
      baseRequest({
        sourceFormat: "csv",
        targetFormat: "json",
        data: textData("a\r\n1\r\n"),
        fileName: "input.csv",
      }),
      () => undefined,
    );
    expect(result.files[0]?.name).toBe("input.json");
  });

  it("calls reportProgress and finishes at 100", async () => {
    const progress: number[] = [];
    await dataModule.convert(baseRequest({}), (percent) => progress.push(percent));
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]).toBe(100);
  });

  it("throws unsupported-conversion for a pair the data module does not own", async () => {
    await expect(
      dataModule.convert(baseRequest({ sourceFormat: "pdf", targetFormat: "png" }), () => undefined),
    ).rejects.toMatchObject({ code: "unsupported-conversion" } satisfies Partial<ConversionError>);
  });
});
