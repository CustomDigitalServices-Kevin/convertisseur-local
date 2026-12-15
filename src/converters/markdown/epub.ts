// MD -> EPUB and HTML -> EPUB: single-chapter EPUB 3 packages built with
// epub-builder.ts. Fidelity "medium": structure (headings/paragraphs/lists/
// tables/emphasis/links/code -- the same tag vocabulary markdownToHtmlBody
// and htmlToMarkdown already carry) survives, but there is no chapter
// splitting by heading, no cover image and no embedded fonts.
import type { ConversionNotice, ConversionOutputFile } from "../../core/types";
import { decodeText } from "../shared/decode-text";
import { htmlLanguage, htmlToXhtmlFragment, markdownToHtmlBody } from "./pipelines";
import { buildEpub } from "./epub-builder";
import type { EpubChapter } from "./epub-builder";
import { baseName, MIME_TYPES, titleFromFileName } from "./naming";
import { toArrayBuffer } from "../shared/binary";

function isoModifiedNow(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, "Z");
}

async function buildSingleChapterEpub(fileName: string, bodyHtml: string, language: string): Promise<ConversionOutputFile> {
  const title = titleFromFileName(fileName);
  const bodyXhtml = await htmlToXhtmlFragment(bodyHtml);
  const chapter: EpubChapter = { id: "chapter-1", title, bodyXhtml };
  const epubBuffer = buildEpub(title, crypto.randomUUID(), isoModifiedNow(), [chapter], language);
  return {
    name: `${baseName(fileName)}.epub`,
    mimeType: MIME_TYPES.epub,
    data: toArrayBuffer(new Uint8Array(epubBuffer)),
  };
}

export async function markdownToEpubFile(data: ArrayBuffer, fileName: string, locale = "en", notices?: Set<ConversionNotice>): Promise<ConversionOutputFile> {
  const markdown = decodeText(data, "md", notices);
  return buildSingleChapterEpub(fileName, markdownToHtmlBody(markdown), locale);
}

export async function htmlToEpubFile(data: ArrayBuffer, fileName: string, locale = "en", notices?: Set<ConversionNotice>): Promise<ConversionOutputFile> {
  const html = decodeText(data, "html", notices);
  return buildSingleChapterEpub(fileName, html, htmlLanguage(html) ?? locale);
}
