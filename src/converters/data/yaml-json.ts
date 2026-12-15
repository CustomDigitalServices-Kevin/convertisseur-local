import { Scalar, YAMLParseError, isAlias, isScalar, parseDocument, stringify, visit } from "yaml";
import { ConversionError } from "../../core/types";
import { JsonNumber, parseJson, stringifyJson } from "./json-numbers";

function jsonDecimal(source: string): string | undefined {
  const decimal = source.replaceAll("_", "")
    .replace(/^\+/, "")
    .replace(/^\./, "0.")
    .replace(/^-\./, "-0.")
    .replace(/\.(?=[eE]|$)/, "");
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(decimal) ? decimal : undefined;
}

export function yamlToJson(text: string): string {
  let value: unknown;
  try {
    const document = parseDocument(text, { intAsBigInt: true });
    if (document.errors[0] !== undefined) throw document.errors[0];
    // Resolve scalar keys before wrapping numeric values, including their anchors.
    visit(document, {
      Map(_, map) {
        const names = new Set<string>();
        for (const pair of map.items) {
          const key = isAlias(pair.key) ? pair.key.resolve(document) : pair.key;
          if (!isScalar(key) || typeof key.value === "symbol") continue;
          let name = key.value === null ? "" : key.toString();
          if (typeof key.value === "number" && Math.abs(key.value) > Number.MAX_SAFE_INTEGER && key.source) {
            name = jsonDecimal(key.source) ?? name;
          }
          if (names.has(name)) throw new ConversionError("yaml-key-collision", "YAML keys collide in JSON");
          names.add(name);
          if (isAlias(pair.key) && (typeof key.value === "number" || typeof key.value === "bigint")) {
            pair.key = new Scalar(name);
          } else if (name !== key.toString() && typeof key.value === "number") {
            key.value = name;
          }
        }
      },
    });
    visit(document, {
      Collection(key) {
        if (key === "key") return visit.SKIP;
      },
      Scalar(key, node) {
        if (key === "key") return;
        const { source } = node;
        if (source === undefined || (typeof node.value !== "bigint" && typeof node.value !== "number")) return;
        if (/^[-+]?0\d/.test(source)) {
          node.value = source;
          return;
        }
        const decimal = jsonDecimal(source);
        if (decimal !== undefined) node.value = new JsonNumber(decimal);
      },
    });
    value = document.toJS();
  } catch (error) {
    if (error instanceof ConversionError) throw error;
    if (error instanceof YAMLParseError) {
      const line = error.linePos?.[0]?.line;
      const location = line === undefined ? "" : ` (line ${String(line)})`;
      throw new ConversionError("corrupted-file", `YAML parse failed: ${error.message}${location}`);
    }
    throw new ConversionError("corrupted-file", `YAML parse failed: ${String(error)}`);
  }
  return stringifyJson(value);
}

export function jsonToYaml(text: string): string {
  const value = parseJson(text, (source) => new JsonNumber(source));
  return stringify(value, {
    customTags: [{
      tag: "!number",
      default: true,
      identify: (item) => item instanceof JsonNumber,
      resolve: (source: string) => new JsonNumber(source),
      stringify: (node) => {
        if (!(node.value instanceof JsonNumber)) throw new TypeError("Expected a JSON number");
        // YAML 1.1 readers require a decimal point and an explicit exponent sign.
        return node.value.source.replace(/^(-?\d+)(?=e)/i, "$1.0").replace(/e(?=\d)/i, "e+");
      },
    }],
  });
}
