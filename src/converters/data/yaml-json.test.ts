import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { jsonToYaml, yamlToJson } from "./yaml-json";
import { expectConversionErrorCode } from "./test-helpers";

describe("yamlToJson", () => {
  it("keeps the original digits of YAML 1.1 decimals with separators", () => {
    const json = yamlToJson("%YAML 1.1\n---\nid: 9_007_199_254_740_993.0\n");
    expect(json).toContain('"id": 9007199254740993.0');
  });

  it("distinguishes padded numeric YAML keys from quoted strings", () => {
    expect(JSON.parse(yamlToJson('0012: A\n"0012": B'))).toEqual({ "12": "A", "0012": "B" });
  });

  it("rejects YAML keys that collide in JSON", () => {
    for (const text of ["1: A\n1.0: B", 'nested:\n  1: A\n  "1": B']) {
      expectConversionErrorCode(() => yamlToJson(text), "yaml-key-collision");
    }
  });

  it("resolves numeric aliases used as YAML keys", () => {
    expect(JSON.parse(yamlToJson("id: &id 42\nitems:\n  *id : A")))
      .toEqual({ id: 42, items: { "42": "A" } });
  });

  it("retains the YAML spelling of composite sequence keys", () => {
    expect(JSON.parse(yamlToJson("? [1, 2]\n: A"))).toEqual({ "[ 1, 2 ]": "A" });
  });

  it("normalizes YAML decimal syntax without rounding the original digits", () => {
    const json = yamlToJson("id: 9007199254740993.\nother: +9007199254740993.0\nrate: -.01234567890123456789\nexp: 9007199254740993.e2\n");
    expect(json).toContain('"id": 9007199254740993,');
    expect(json).toContain('"other": 9007199254740993.0,');
    expect(json).toContain('"rate": -0.01234567890123456789,');
    expect(json).toContain('"exp": 9007199254740993e2\n');
  });

  it("keeps canonical numeric YAML keys and preserves large identifiers", () => {
    expect(JSON.parse(yamlToJson('1.0: ok\n9007199254740993: large\n"2.0": quoted\n')))
      .toEqual({ "1": "ok", "9007199254740993": "large", "2.0": "quoted" });
  });

  it("preserves exact YAML numbers and zero-padded identifiers in JSON", () => {
    const json = yamlToJson("id: 9007199254740993\ncode: 0012\nrate: 1.10\nexp: 1e3\n");
    expect(json).toContain('"id": 9007199254740993');
    expect(json).toContain('"code": "0012"');
    expect(json).toContain('"rate": 1.10');
    expect(json).toContain('"exp": 1e3');
  });

  it("converts scalars, preserving native types", () => {
    const yaml = "name: Alice\nage: 42\nactive: true\nnickname: null\n";
    const result = JSON.parse(yamlToJson(yaml)) as Record<string, unknown>;
    expect(result).toEqual({ name: "Alice", age: 42, active: true, nickname: null });
  });

  it("converts nested mappings and sequences", () => {
    const yaml = "user:\n  name: Bob\n  tags:\n    - admin\n    - beta\n";
    const result = JSON.parse(yamlToJson(yaml)) as {
      user: { name: string; tags: string[] };
    };
    expect(result.user.name).toBe("Bob");
    expect(result.user.tags).toEqual(["admin", "beta"]);
  });

  it("throws corrupted-file for malformed YAML", () => {
    const malformed = "a: [1, 2\nb: 3\n"; // unclosed flow sequence
    expectConversionErrorCode(() => yamlToJson(malformed), "corrupted-file");
  });
});

describe("jsonToYaml", () => {
  it("writes numeric exponents for both YAML 1.1 and YAML 1.2 readers", () => {
    const yaml = jsonToYaml('{"scale":1e3,"threshold":1e-6}');
    expect(yaml).toContain("scale: 1.0e+3");
    expect(yaml).toContain("threshold: 1.0e-6");
    for (const version of ["1.1", "1.2"] as const) {
      expect(parse(yaml, { version })).toEqual({ scale: 1000, threshold: 0.000001 });
    }
  });

  it("writes exact JSON numbers to YAML without quoting them", () => {
    const yaml = jsonToYaml('{"id":9007199254740993,"code":"0012","rate":1.10,"exp":1e3}');
    expect(yaml).toContain("id: 9007199254740993");
    expect(yaml).toContain("rate: 1.10");
    expect(yaml).toContain("exp: 1.0e+3");
    expect(yamlToJson(yaml)).toContain('"code": "0012"');
  });

  it("round-trips a flat object back to equivalent YAML", () => {
    const json = JSON.stringify({ name: "Alice", age: 42, active: true });
    const yaml = jsonToYaml(json);
    expect(JSON.parse(yamlToJson(yaml))).toEqual({ name: "Alice", age: 42, active: true });
  });

  it("round-trips an array of objects", () => {
    const json = JSON.stringify([{ id: 1 }, { id: 2 }]);
    const yaml = jsonToYaml(json);
    expect(JSON.parse(yamlToJson(yaml))).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("throws corrupted-file for malformed JSON input", () => {
    expectConversionErrorCode(() => jsonToYaml("{not valid json"), "corrupted-file");
  });
});
