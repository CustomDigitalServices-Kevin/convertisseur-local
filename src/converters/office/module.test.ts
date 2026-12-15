import { describe, expect, it } from "vitest";
import { officeModule } from "./module";
import { csvToXlsxFiles } from "./csv-to-xlsx";
import { jsonToCsv } from "../data/json-csv";
import { loadWorkbook } from "./xlsx-shared";
import { expectDefined } from "./test-assert";
import { loadFixture } from "./fixtures";
import { ConversionError } from "../../core/types";
import type { ConversionRequest } from "../../core/types";

function baseRequest(overrides: Partial<ConversionRequest>): ConversionRequest {
  return {
    jobId: "job-1",
    sourceFormat: "xlsx",
    targetFormat: "csv",
    data: loadFixture("sample-multisheet.xlsx"),
    fileName: "sample-multisheet.xlsx",
    options: {},
    ...overrides,
  };
}

describe("officeModule.convert", () => {
  it("keeps unquoted recipients in one XLSX cell when importing a legacy single-column CSV", async () => {
    const data = new TextEncoder().encode("Destinataires\r\nalice@example.fr; bob@example.fr\r\n").buffer;
    const [xlsx] = await csvToXlsxFiles(data, "recipients.csv");
    const workbook = await loadWorkbook(expectDefined(xlsx, "workbook").data);
    const sheet = expectDefined(workbook.worksheets[0], "sheet");
    expect(sheet.getCell("A2").value).toBe("alice@example.fr; bob@example.fr");
    expect(sheet.getCell("B2").value).toBeNull();
  });

  it("keeps a semicolon in one cell across an XLSX to CSV to XLSX round trip", async () => {
    const source = new TextEncoder().encode('Note\n"Paris; Lyon"').buffer;
    const [xlsx] = await csvToXlsxFiles(source, "notes.csv");
    const data = expectDefined(xlsx, "workbook").data;
    const csv = await officeModule.convert(baseRequest({ data }), () => undefined);
    const [output] = await csvToXlsxFiles(expectDefined(csv.files[0], "CSV").data, "notes.csv");
    const workbook = await loadWorkbook(expectDefined(output, "reimported workbook").data);
    const sheet = expectDefined(workbook.worksheets[0], "sheet");
    expect(sheet.getCell("A2").value).toBe("Paris; Lyon");
    expect(sheet.getCell("B2").value).toBeNull();
  });

  it("keeps an empty middle XLSX column in place through JSON and CSV", async () => {
    const csv = new TextEncoder().encode("Nom,,Ville\nAlice,,Paris").buffer;
    const [xlsx] = await csvToXlsxFiles(csv, "names.csv");
    const data = expectDefined(xlsx, "workbook").data;
    const result = await officeModule.convert(baseRequest({ targetFormat: "json", data }), () => undefined);
    const json = new TextDecoder().decode(result.files[0]?.data);
    expect(jsonToCsv(json)).toBe("Nom,column_2,Ville\r\nAlice,,Paris\r\n");
    expect(result.notices).toEqual(["columns-added"]);
  });

  it("reserves explicit XLSX names when naming an empty middle column", async () => {
    const csv = new TextEncoder().encode("column_2\nAlice,,Paris").buffer;
    const [xlsx] = await csvToXlsxFiles(csv, "names.csv");
    const data = expectDefined(xlsx, "workbook").data;
    const result = await officeModule.convert(baseRequest({ targetFormat: "json", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { column_2: "Alice", column_2_2: "", column_3: "Paris" },
    ]);
    expect(result.notices).toEqual(["columns-added", "columns-renamed"]);
  });

  it("reports a generated XLSX column beyond the last header", async () => {
    const csv = new TextEncoder().encode("Nom\nAlice,Paris").buffer;
    const [xlsx] = await csvToXlsxFiles(csv, "names.csv");
    const data = expectDefined(xlsx, "workbook").data;
    const result = await officeModule.convert(baseRequest({ targetFormat: "json", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Nom: "Alice", column_2: "Paris" },
    ]);
    expect(result.notices).toEqual(["columns-added"]);
  });

  it("retains duplicate XLSX columns and reports the rename", async () => {
    const csv = new TextEncoder().encode("Nom,Nom\nAlice,Martin").buffer;
    const [xlsx] = await csvToXlsxFiles(csv, "names.csv");
    const data = expectDefined(xlsx, "workbook").data;
    const result = await officeModule.convert(baseRequest({ targetFormat: "json", data }), () => undefined);
    expect(JSON.parse(new TextDecoder().decode(result.files[0]?.data))).toEqual([
      { Nom: "Alice", Nom_2: "Martin" },
    ]);
    expect(result.notices).toEqual(["columns-renamed"]);
  });

  it("preserves Windows CSV accents in XLSX and reports the encoding", async () => {
    const data = new Uint8Array([99, 97, 102, 233]).buffer;
    const result = await officeModule.convert(
      baseRequest({ sourceFormat: "csv", targetFormat: "xlsx", data }), () => undefined,
    );
    const workbook = await loadWorkbook(expectDefined(result.files[0], "workbook").data);
    expect(workbook.worksheets[0]?.getCell("A1").value).toBe("café");
    expect(result.notices).toEqual(["windows-1252"]);
  });

  it("sets the interface language on every HTML sheet", async () => {
    const result = await officeModule.convert(
      baseRequest({ targetFormat: "html", options: { locale: "fr" } }), () => undefined,
    );
    expect(result.files).toHaveLength(2);
    for (const file of result.files) expect(new TextDecoder().decode(file.data)).toContain('<html lang="fr">');
  });

  it("xlsx -> csv is fidelity 'high'", async () => {
    const result = await officeModule.convert(baseRequest({}), () => undefined);
    expect(result.fidelity).toBe("high");
    expect(result.files.length).toBeGreaterThan(0);
  });

  it("xlsx -> json is fidelity 'high'", async () => {
    const result = await officeModule.convert(
      baseRequest({ targetFormat: "json" }),
      () => undefined,
    );
    expect(result.fidelity).toBe("high");
  });

  it("xlsx -> html is fidelity 'high'", async () => {
    const result = await officeModule.convert(
      baseRequest({ targetFormat: "html" }),
      () => undefined,
    );
    expect(result.fidelity).toBe("high");
  });

  it("xlsx -> pdf is fidelity 'medium'", async () => {
    const result = await officeModule.convert(
      baseRequest({ targetFormat: "pdf" }),
      () => undefined,
    );
    expect(result.fidelity).toBe("medium");
    expect(result.files).toHaveLength(1);
  });

  it("csv -> xlsx is fidelity 'high'", async () => {
    const csv = new TextEncoder().encode("a,b\n1,2\n").buffer;
    const result = await officeModule.convert(
      baseRequest({ sourceFormat: "csv", targetFormat: "xlsx", data: csv, fileName: "data.csv" }),
      () => undefined,
    );
    expect(result.fidelity).toBe("high");
  });

  it("docx -> pdf is fidelity 'preview'", async () => {
    const result = await officeModule.convert(
      baseRequest({
        sourceFormat: "docx",
        targetFormat: "pdf",
        data: loadFixture("sample.docx"),
        fileName: "sample.docx",
      }),
      () => undefined,
    );
    expect(result.fidelity).toBe("preview");
    expect(result.files).toHaveLength(1);
  });

  it("calls reportProgress at least once and finishes at 100", async () => {
    const progress: number[] = [];
    await officeModule.convert(baseRequest({}), (percent) => progress.push(percent));
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]).toBe(100);
  });

  it("throws unsupported-conversion for a pair the office module does not own", async () => {
    await expect(
      officeModule.convert(
        baseRequest({ sourceFormat: "png", targetFormat: "pdf" }),
        () => undefined,
      ),
    ).rejects.toMatchObject({ code: "unsupported-conversion" } satisfies Partial<ConversionError>);
  });
});
