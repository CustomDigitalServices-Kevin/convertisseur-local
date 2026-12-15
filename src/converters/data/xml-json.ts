import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";
import { ConversionError } from "../../core/types";
import { JsonNumber, parseJson, stringifyJson } from "./json-numbers";

// XML <-> JSON via fast-xml-parser (MIT). `XMLBuilder` and `XMLValidator` are
// both marked deprecated upstream in favor of two now-separate packages
// (fast-xml-builder, fast-xml-validator per node_modules/fast-xml-parser's
// own README "Before using this library" section) -- but both classes are
// still shipped and fully functional in the installed 5.10.1, and pulling in
// either replacement would add a dependency beyond the ones approved for
// this task. Flagged for the team: a future fast-xml-parser major version
// may remove XMLBuilder/XMLValidator outright, which would need re-approval
// to add fast-xml-builder/fast-xml-validator at that point.
//
// ignoreAttributes: false + attributeNamePrefix: "@_" preserves attributes
// on both sides, matching the brief ("attributs préservés avec préfixe @_").
// Array handling is fast-xml-parser's own default: a tag repeated as a
// sibling becomes a JS array, a tag that appears once stays a scalar/object
// -- this is the well-known single-item-vs-array XML/JSON impedance
// mismatch, not something this module can resolve without a schema, so a
// round trip is only guaranteed stable for XML that already used a given
// tag consistently (always-one or always-many) within one document.
const PARSE_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  tagValueProcessor(_name: string, value: string) {
    if (/[.eE]/.test(value)) {
      const decimal = value.replace(/^\+/, "").replace(/^\.(?=\d)/, "0.").replace(/^-\.(?=\d)/, "-0.").replace(/\.$/, "");
      if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(decimal)) return new JsonNumber(decimal);
    }
    // Returning null keeps the original text instead of coercing a lossy number.
    const number = Number(value);
    if (Number.isNaN(number)) return value === "true" || value === "false" ? value : null;
    if (String(number) !== value || (Number.isInteger(number) && !Number.isSafeInteger(number))) return null;
    return value;
  },
};
// XML 1.0 names include supplementary code points that the builder misses.
const nameStart = "A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF" +
  "\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}";
const localName = `[${nameStart}][\u0300-\u036F${nameStart}0-9.\u00B7\u203F-\u2040-]*`;
const qualifiedName = new RegExp(`^${localName}(?::${localName})?$`, "u");
const BUILD_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  format: true,
  sanitizeName(name: string): string {
    if (qualifiedName.test(name)) return name;
    throw new ConversionError("invalid-xml-output", `Invalid XML qualified name: ${name}`);
  },
  // Without this, XMLBuilder renders any attribute whose value is the
  // literal string "true"/"false" as a valueless HTML5-style boolean
  // attribute (e.g. `<child active>` instead of `<child active="true">`),
  // which XMLValidator then rejects by default on the way back in (verified
  // by xml-json.test.ts's round-trip test failing without this option).
  // Forcing an explicit value keeps output unambiguous for generic XML.
  suppressBooleanAttributes: false,
};

function validateXml(text: string, code: "corrupted-file" | "invalid-xml-output"): void {
  // Escape supplementary name characters only in the validator's copy. Escape
  // underscores too so distinct opening and closing names stay distinct.
  const validationText = text.replace(/[_\u{10000}-\u{EFFFF}]/gu, (char) =>
    char === "_" ? "__" : `_${String(char.codePointAt(0))}_`);
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the file header comment: no unapproved replacement dependency available yet.
  const validation = XMLValidator.validate(validationText);
  if (validation !== true) {
    throw new ConversionError(
      code,
      `XML parse failed: ${validation.err.msg} (line ${String(validation.err.line)}, col ${String(validation.err.col)})`,
    );
  }
}

export function xmlToJson(text: string): string {
  validateXml(text, "corrupted-file");
  let value: unknown;
  try {
    value = new XMLParser(PARSE_OPTIONS).parse(text);
  } catch (error) {
    throw new ConversionError("corrupted-file", `XML parse failed: ${String(error)}`);
  }
  return stringifyJson(value);
}

// XMLBuilder checks qualified name syntax but does not check namespace scope.
function checkPrefixes(name: string, value: unknown, inherited: readonly string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) checkPrefixes(name, item, inherited);
    return;
  }
  const fields: [string, unknown][] = value && typeof value === "object" ? Object.entries(value) : [];
  const prefixes = inherited.concat(fields
    .filter(([key, uri]) => key.startsWith("@_xmlns:") && typeof uri === "string" && uri.trim())
    .map(([key]) => key.slice("@_xmlns:".length)));
  const prefix = /^([^:]+):[^:]+$/.exec(name)?.[1];
  if (prefix && !prefixes.includes(prefix)) {
    throw new ConversionError("undeclared-xml-prefix", `Undeclared XML prefix: ${prefix}`);
  }
  for (const [key, child] of fields) {
    if (!key.startsWith("@_xmlns:")) checkPrefixes(key.replace(/^@_/, ""), child, prefixes);
  }
}

export function jsonToXml(text: string): string {
  // XMLBuilder emits null items before the array. Empty text keeps their position.
  let value = parseJson(text, (source) => source, "");
  if (value === null || typeof value !== "object") {
    value = { root: value };
  } else if (Array.isArray(value)) {
    value = { root: { item: value } };
  } else if (Object.entries(value).filter(([key, child]) =>
    !key.startsWith("?") && !(Array.isArray(child) && child.length === 0)
  ).length !== 1) {
    // XMLValidator does not count self-closing roots.
    throw new ConversionError("invalid-xml-output", "Expected a single XML root element");
  } else if ("?xml" in value) {
    const declaration = value["?xml"];
    // The data module encodes the output with TextEncoder.
    if (declaration !== null && typeof declaration === "object" && "@_encoding" in declaration) {
      declaration["@_encoding"] = "UTF-8";
    }
  }

  let xml: string;
  try {
    checkPrefixes("", value, ["xml"]);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the file header comment: no unapproved replacement dependency available yet.
    xml = new XMLBuilder(BUILD_OPTIONS).build(value);
  } catch (error) {
    if (error instanceof ConversionError) throw error;
    throw new ConversionError("internal-error", `XML build failed: ${String(error)}`);
  }
  if (/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(xml)) {
    throw new ConversionError("invalid-xml-character", "Invalid XML character");
  }
  validateXml(xml, "invalid-xml-output");
  return xml;
}
