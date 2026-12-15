// Domain types shared by the conversion core, the converter modules (T3-T5)
// and the UI (T6). Keep this file dependency-free: it is imported by workers
// and by the main thread alike.

export const FILE_FORMATS = [
  "pdf",
  "png",
  "jpeg",
  "webp",
  "avif",
  "svg",
  "xlsx",
  "csv",
  "docx",
  "json",
  "html",
  "zip",
  "md",
  "txt",
  "tiff",
  "gif",
  "bmp",
  "yaml",
  "xml",
  "epub",
] as const;

export type FileFormat = (typeof FILE_FORMATS)[number];

/** How faithful the output is to what a native application would produce. */
export type Fidelity = "high" | "medium" | "preview";

export interface ConversionRequest {
  /** Unique id chosen by the caller, echoed back in progress/result messages. */
  jobId: string;
  sourceFormat: FileFormat;
  targetFormat: FileFormat;
  /** Raw bytes of the source file. Transferred (not copied) to the worker. */
  data: ArrayBuffer;
  fileName: string;
  options: ConversionOptions;
}

export interface ConversionOptions {
  locale?: "fr" | "en";
  /** 0..1 quality for lossy image targets (jpeg/webp/avif). */
  quality?: number;
  /** Render scale for PDF page rasterization (1 = 72 dpi base). */
  scale?: number;
  /** 1-based page selection for PDF split/extract; empty = all pages. */
  pages?: number[];
  /** Output dimension for vector rasterization (svg -> png). */
  width?: number;
  /**
   * Additional whole source files, in the order they should be combined.
   * Used by PDF merge (multiple PDFs -> one) and multi-image -> PDF, where
   * `request.data` carries the first file and each entry here is one more
   * file appended after it. The infra sends one primary file per request;
   * this is the seam a converter module uses for the rest.
   */
  extraInputs?: ArrayBuffer[];
}

export interface ConversionOutputFile {
  name: string;
  mimeType: string;
  data: ArrayBuffer;
}

export type ConversionNotice = "columns-renamed" | "columns-added" | "windows-1252";

export interface ConversionSuccess {
  notices?: ConversionNotice[];
  jobId: string;
  files: ConversionOutputFile[];
  fidelity: Fidelity;
  /** Wall-clock duration of the conversion inside the worker, in ms. */
  durationMs: number;
}

export interface ConversionFailure {
  line?: number;
  jobId: string;
  /** Stable machine-readable code; the UI maps codes to localized messages. */
  code: ConversionErrorCode;
  /** Technical detail in English for the console, never shown raw to users. */
  detail: string;
}

export type ConversionErrorCode =
  | "unsupported-conversion"
  | "corrupted-file"
  | "password-protected"
  | "file-too-large"
  | "cancelled"
  | "internal-error"
  | "invalid-utf8"
  | "yaml-key-collision"
  | "invalid-encoding"
  | "invalid-xml-output"
  | "undeclared-xml-prefix"
  | "invalid-xml-character"
  | "unclosed-csv-quote"
  | "gdoc-pointer"
  | "gsheet-pointer"
  | "gslides-pointer"
  | "gdraw-pointer";

/** Messages sent from the main thread to a conversion worker. */
export type WorkerInbound =
  | { kind: "convert"; request: ConversionRequest }
  | { kind: "cancel"; jobId: string };

/** Messages sent from a conversion worker back to the main thread. */
export type WorkerOutbound =
  | { kind: "progress"; jobId: string; percent: number }
  | { kind: "success"; result: ConversionSuccess }
  | { kind: "failure"; failure: ConversionFailure };

export class ConversionError extends Error {
  readonly code: ConversionErrorCode;

  constructor(code: ConversionErrorCode, detail: string, readonly line?: number) {
    super(detail);
    this.name = "ConversionError";
    this.code = code;
  }
}
