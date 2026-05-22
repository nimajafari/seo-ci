import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Report } from "../../../src/lib/report";
import { validateJsonLdInHtml, getTypes, collectNodes, type JsonLdOptions } from "./jsonld";

function fixture(rel: string): string {
  return readFileSync(fileURLToPath(new URL(`../../../fixtures/${rel}`, import.meta.url)), "utf8");
}

function validate(html: string, source: string, opts: JsonLdOptions = { consistency: false }) {
  const report = new Report({ name: "validate-jsonld" });
  validateJsonLdInHtml(report, html, source, opts);
  return report;
}

describe("getTypes / collectNodes (pure)", () => {
  it("normalizes @type to an array", () => {
    expect(getTypes({ "@type": "Product" })).toEqual(["Product"]);
    expect(getTypes({ "@type": ["Product", "Thing"] })).toEqual(["Product", "Thing"]);
    expect(getTypes({})).toEqual([]);
  });
  it("flattens arrays and @graph", () => {
    expect(collectNodes([{ a: 1 }, { b: 2 }])).toHaveLength(2);
    expect(collectNodes({ "@graph": [{ a: 1 }, { b: 2 }] })).toHaveLength(2);
    expect(collectNodes({ a: 1 })).toHaveLength(1);
  });
});

describe("validate-jsonld: good fixtures", () => {
  it("accepts a valid Product with consistency", () => {
    expect(validate(fixture("good/page-1.html"), "page-1", { consistency: true }).ok).toBe(true);
  });
  it("accepts a valid Article", () => {
    expect(validate(fixture("good/page-2.html"), "page-2", { consistency: true }).ok).toBe(true);
  });
  it("accepts a page with BreadcrumbList + Organization (two blocks)", () => {
    expect(validate(fixture("good/page-3.html"), "page-3").ok).toBe(true);
  });
});

describe("validate-jsonld: broken fixtures", () => {
  it("flags invalid JSON", () => {
    const r = validate(fixture("broken/jsonld-invalid.html"), "invalid");
    expect(r.findings.some((f) => f.code === "JSONLD_INVALID_JSON")).toBe(true);
  });
  it("flags an invalid schema shape (missing name, price object)", () => {
    const r = validate(fixture("broken/jsonld-bad-shape.html"), "bad-shape");
    expect(r.findings.some((f) => f.code === "JSONLD_SCHEMA_INVALID")).toBe(true);
  });
  it("flags markup that lies about the page in consistency mode", () => {
    const r = validate(fixture("broken/jsonld-inconsistent.html"), "inconsistent", { consistency: true });
    expect(r.findings.some((f) => f.code === "JSONLD_INCONSISTENT")).toBe(true);
  });
  it("does NOT flag inconsistency when consistency mode is off", () => {
    const r = validate(fixture("broken/jsonld-inconsistent.html"), "inconsistent", { consistency: false });
    expect(r.findings.some((f) => f.code === "JSONLD_INCONSISTENT")).toBe(false);
  });
});

describe("validate-jsonld: no blocks", () => {
  it("emits a notice (not an error) when a page has no JSON-LD", () => {
    const r = validate("<html><body><h1>nothing</h1></body></html>", "empty");
    expect(r.findings.some((f) => f.code === "JSONLD_NONE")).toBe(true);
    expect(r.ok).toBe(true);
  });
});
