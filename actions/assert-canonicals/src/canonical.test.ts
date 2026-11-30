import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Report } from "../../../src/lib/report";
import { evaluateCanonical, parseLinkCanonical, type CanonicalInput } from "./canonical";
import { checkCanonicals } from "./run";
import { startFixtureServer, type RunningFixtureServer } from "../../../tests/helpers/fixture-server.mjs";

function evalOne(over: Partial<CanonicalInput>) {
  const report = new Report({ name: "assert-canonicals" });
  const input: CanonicalInput = {
    url: "https://x.com/a",
    expected: "https://x.com/a",
    htmlCanonical: "https://x.com/a",
    headerCanonical: null,
    canonicalCount: 1,
    ...over,
  };
  evaluateCanonical(report, input, "any");
  return report;
}

describe("parseLinkCanonical", () => {
  it("extracts and resolves a canonical Link header", () => {
    expect(parseLinkCanonical('</a>; rel="canonical"', "https://x.com/")).toBe("https://x.com/a");
    expect(parseLinkCanonical('<https://x.com/a>; rel=canonical', "https://x.com/")).toBe("https://x.com/a");
    expect(parseLinkCanonical('<https://x.com/a>; rel="prev"', "https://x.com/")).toBeNull();
    expect(parseLinkCanonical(null, "https://x.com/")).toBeNull();
  });
});

describe("evaluateCanonical (pure)", () => {
  it("passes a self-canonical page", () => {
    expect(evalOne({}).ok).toBe(true);
  });
  it("flags more than one canonical", () => {
    const r = evalOne({ canonicalCount: 2 });
    expect(r.findings.some((f) => f.code === "CANONICAL_MULTIPLE")).toBe(true);
  });
  it("flags HTML vs HTTP header conflict", () => {
    const r = evalOne({ htmlCanonical: "https://x.com/a", headerCanonical: "https://x.com/b" });
    expect(r.findings.some((f) => f.code === "CANONICAL_CONFLICT")).toBe(true);
  });
  it("flags a missing canonical", () => {
    const r = evalOne({ htmlCanonical: null, headerCanonical: null });
    expect(r.findings.some((f) => f.code === "CANONICAL_MISSING")).toBe(true);
  });
  it("flags a mismatch against expected", () => {
    const r = evalOne({ htmlCanonical: "https://x.com/other", expected: "https://x.com/a" });
    expect(r.findings.some((f) => f.code === "CANONICAL_MISMATCH")).toBe(true);
  });
  it("falls back to the header canonical when HTML has none", () => {
    const r = evalOne({ htmlCanonical: null, headerCanonical: "https://x.com/a" });
    expect(r.ok).toBe(true);
  });
});

describe("assert-canonicals (URL mode, live fixture server)", () => {
  let server: RunningFixtureServer;
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(async () => {
    await server.close();
  });

  it("passes a self-canonical page whose HTML and Link header agree", async () => {
    const r = await checkCanonicals([{ left: `${server.origin}/good/page-1.html` }], {
      canonicalForm: "any",
      userAgent: "Googlebot",
      strict: false,
    });
    expect(r.ok, r.toText()).toBe(true);
  });

  it("fails on HTML-vs-header conflict", async () => {
    const r = await checkCanonicals([{ left: `${server.origin}/broken/canonical-conflict.html` }], {
      canonicalForm: "any",
      userAgent: "Googlebot",
      strict: false,
    });
    expect(r.findings.some((f) => f.code === "CANONICAL_CONFLICT")).toBe(true);
  });

  it("fails on a missing canonical", async () => {
    const r = await checkCanonicals([{ left: `${server.origin}/broken/canonical-missing.html` }], {
      canonicalForm: "any",
      userAgent: "Googlebot",
      strict: false,
    });
    expect(r.findings.some((f) => f.code === "CANONICAL_MISSING")).toBe(true);
  });
});

describe("HTML canonical extraction is case- and token-tolerant", () => {
  it("matches rel=Canonical and multi-token rel values", async () => {
    const { extractHtmlCanonical, countHtmlCanonicals } = await import("../../../src/lib/html");
    expect(extractHtmlCanonical('<link rel="Canonical" href="/a">', "https://x.com/")).toBe("https://x.com/a");
    expect(countHtmlCanonicals('<link rel="canonical" href="/a"><link rel="CANONICAL" href="/b">')).toBe(2);
    expect(extractHtmlCanonical('<link rel="noncanonical" href="/a">', "https://x.com/")).toBeNull();
  });
});
