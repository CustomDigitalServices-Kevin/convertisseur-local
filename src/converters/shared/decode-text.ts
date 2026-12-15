import { ConversionError } from "../../core/types";
import type { ConversionNotice, FileFormat } from "../../core/types";

function xmlEncoding(bytes: Uint8Array): string {
  if (bytes[0] === 0 && bytes[1] === 60) return "utf-16be";
  if (bytes[0] === 60 && bytes[1] === 0) return "utf-16le";
  // The XML declaration itself uses ASCII in ASCII-compatible encodings.
  const end = bytes.indexOf(62);
  if (end < 0) return "utf-8";
  const declaration = new TextDecoder("ascii").decode(bytes.subarray(0, end));
  return /^<\?xml\s[^?]*?\bencoding\s*=\s*["']([^"']+)["']/i.exec(declaration)?.[1] ?? "utf-8";
}

// TextDecoder aliases these ISO encodings to Windows code pages. Mask C1
// controls before decoding, then restore them at their single-byte offsets.
function decodeIso(bytes: Uint8Array, codePage: string): string {
  const masked = bytes.map((byte) => byte >= 0x80 && byte <= 0x9f ? 0 : byte);
  return new TextDecoder(codePage, { fatal: true }).decode(masked)
    .replaceAll("\0", (_, offset: number) => String.fromCharCode(bytes[offset] ?? 0));
}

export function decodeText(data: ArrayBuffer, format: FileFormat, notices?: Set<ConversionNotice>): string {
  const bytes = new Uint8Array(data);
  const utf8Only = format === "json" || format === "yaml";
  // Raw NUL is invalid in both syntaxes but passes strict UTF-8 decoding in BOM-less UTF-16.
  if (utf8Only && bytes.includes(0)) throw new ConversionError("invalid-utf8", "Unexpected NUL in UTF-8 input");
  const utf8Bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const littleEndian = bytes[0] === 0xff && bytes[1] === 0xfe;
  const bigEndian = bytes[0] === 0xfe && bytes[1] === 0xff;
  let encoding = "utf-8";
  if (!utf8Only && !utf8Bom) {
    if (littleEndian) encoding = "utf-16le";
    else if (bigEndian) encoding = "utf-16be";
    else if (format === "xml") encoding = xmlEncoding(bytes);
  }
  try {
    if (format === "xml") {
      if (/^(?:iso[-_]?8859[-_]1(?::1987)?|latin-?1|l1|csisolatin1|iso-ir-100)$/i.test(encoding)) {
        return decodeIso(bytes, "windows-1252");
      }
      if (/^(?:iso[-_]?8859[-_]9(?::1989)?|latin-?5|l5|csisolatin5|iso-ir-148)$/i.test(encoding)) {
        return decodeIso(bytes, "windows-1254");
      }
      if (/^iso[-_]?8859[-_]11$/i.test(encoding)) return decodeIso(bytes, "windows-874");
    }
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    if (utf8Only) throw new ConversionError("invalid-utf8", "Expected UTF-8 input");
    if (utf8Bom || littleEndian || bigEndian || !["csv", "txt", "md", "html"].includes(format)) {
      throw new ConversionError("invalid-encoding", `Invalid or unsupported encoding: ${encoding}`);
    }
    notices?.add("windows-1252");
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
