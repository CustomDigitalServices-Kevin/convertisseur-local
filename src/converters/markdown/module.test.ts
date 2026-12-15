import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { markdownModule } from "./module";
import { CONVERSIONS } from "../../core/registry";
import type { ConversionRequest, FileFormat } from "../../core/types";
import { ConversionError } from "../../core/types";
import { loadFixture } from "./fixtures";

function request(source: FileFormat, target: FileFormat, data: ArrayBuffer, fileName: string): ConversionRequest {
  return { jobId: "job-1", sourceFormat: source, targetFormat: target, data, fileName, options: {} };
}

describe("markdownModule", () => {
  it("reports Windows decoding for Markdown, HTML and plain text", async () => {
    const data = new Uint8Array([99, 97, 102, 233]).buffer;
    for (const [source, target] of [["md", "html"], ["html", "txt"], ["txt", "md"]] as const) {
      const result = await markdownModule.convert(request(source, target, data, "source"), () => undefined);
      expect(new TextDecoder().decode(result.files[0]?.data)).toContain("café");
      expect(result.notices).toEqual(["windows-1252"]);
    }
  });

  it("uses the interface language in Markdown HTML output", async () => {
    const input = request("md", "html", new TextEncoder().encode("Bonjour").buffer, "note.md");
    input.options = { locale: "fr" };
    const result = await markdownModule.convert(input, () => undefined);
    expect(new TextDecoder().decode(result.files[0]?.data)).toContain('<html lang="fr">');
  });

  it("uses the HTML root language or interface locale throughout EPUB", async () => {
    for (const [source, text, lang] of [
      ["html", '<!doctype html><HTML LANG="pt-BR"><body>Olá</body></HTML>', "pt-BR"],
      ["html", '<p lang="it">Ciao</p>', "fr"],
      ["md", "Bonjour", "fr"],
    ] as const) {
      const input = request(source, "epub", new TextEncoder().encode(text).buffer, "book");
      input.options = { locale: "fr" };
      const result = await markdownModule.convert(input, () => undefined);
      const [file] = result.files;
      if (file === undefined) throw new Error("Missing EPUB");
      const entries = unzipSync(new Uint8Array(file.data));
      const decode = (path: string): string => new TextDecoder().decode(entries["OEBPS/" + path]);
      expect(decode("content.opf")).toContain("<dc:language>" + lang + "</dc:language>");
      for (const path of ["nav.xhtml", "chapter-1.xhtml"]) {
        expect(decode(path)).toContain('lang="' + lang + '"');
      }
    }
  });

  it("converts md -> html and reports 100% progress at the end", async () => {
    const progress: number[] = [];
    const result = await markdownModule.convert(
      request("md", "html", loadFixture("markdown-rich.md"), "markdown-rich.md"),
      (p) => progress.push(p),
    );
    expect(result.fidelity).toBe("high");
    expect(result.files).toHaveLength(1);
    expect(progress.at(-1)).toBe(100);
  });

  it("converts docx -> md with preview fidelity", async () => {
    const result = await markdownModule.convert(
      request("docx", "md", loadFixture("sample.docx"), "sample.docx"),
      () => undefined,
    );
    expect(result.fidelity).toBe("preview");
    expect(result.files[0]?.name).toBe("sample.md");
  });

  it("converts md -> epub with medium fidelity", async () => {
    const result = await markdownModule.convert(
      request("md", "epub", loadFixture("markdown-rich.md"), "markdown-rich.md"),
      () => undefined,
    );
    expect(result.fidelity).toBe("medium");
    expect(result.files[0]?.mimeType).toBe("application/epub+zip");
  });

  it("rejects an unsupported pair with a stable error code", async () => {
    await expect(
      markdownModule.convert(request("md", "json", new ArrayBuffer(0), "x.md"), () => undefined),
    ).rejects.toMatchObject({ code: "unsupported-conversion" } satisfies Partial<ConversionError>);
  });

  it("handles every non-PDF, non-DOCX markdown-owned pair from the core registry without throwing unsupported-conversion", async () => {
    // PDF sources need a real PDF loader (see pdf-outputs.test.ts for why
    // that cannot run under Vitest). DOCX sources need a real zip fixture,
    // not the trivial text buffer used here for every other pair; that path
    // is already covered by "converts docx -> md" above and by
    // html-to-markdown.test.ts. This leaves dispatch coverage for md/html/txt
    // sources, proving each pair resolves to a real converter instead of
    // falling through to "unsupported-conversion".
    const markdownPairs = CONVERSIONS.filter(
      (entry) => entry.module === "markdown" && entry.source !== "pdf" && entry.source !== "docx",
    );
    expect(markdownPairs.length).toBeGreaterThan(0);

    for (const pair of markdownPairs) {
      const data = new TextEncoder().encode("# T\n\nHello.").buffer;
      const promise = markdownModule.convert(
        request(pair.source, pair.target, data, `x.${pair.source}`),
        () => undefined,
      );
      await expect(promise).resolves.toBeDefined();
    }
  });
});
