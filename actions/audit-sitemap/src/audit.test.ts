import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { auditSitemap, linkHeaderCanonical } from "./audit";
import { startFixtureServer, type RunningFixtureServer } from "../../../tests/helpers/fixture-server.mjs";

let server: RunningFixtureServer;

beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(async () => {
  await server.close();
});

const opts = {
  sample: 0,
  canonicalForm: "any" as const,
  maxRedirectHops: 0,
  userAgent: "Googlebot",
  strict: false,
};

describe("audit-sitemap (URL mode, live fixture server)", () => {
  it("passes a clean sitemap-index + urlset", async () => {
    const report = await auditSitemap(`${server.origin}/good/sitemap.xml`, opts);
    expect(report.ok, report.toText()).toBe(true);
    expect(report.counts().errors).toBe(0);
  });

  it("catches every planted defect in the broken sitemap", async () => {
    const report = await auditSitemap(`${server.origin}/broken/sitemap.xml`, opts);
    expect(report.ok).toBe(false);
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes).toContain("SITEMAP_URL_STATUS"); // the 404
    expect(codes).toContain("SITEMAP_NOINDEX");
    expect(codes).toContain("SITEMAP_CANONICAL_MISMATCH");
    expect(codes).toContain("SITEMAP_LASTMOD_INVALID");
    expect(codes).toContain("SITEMAP_STAGING_HOST");
  });
});

describe("audit-sitemap: XML hardening + malformed input", () => {
  it("refuses an XXE payload", async () => {
    const report = await auditSitemap(`${server.origin}/broken/sitemap-xxe.xml`, opts);
    expect(report.findings.some((f) => f.code === "SITEMAP_XXE")).toBe(true);
  });
  it("reports malformed XML", async () => {
    const report = await auditSitemap(`${server.origin}/broken/sitemap-malformed.xml`, opts);
    expect(report.findings.some((f) => f.code === "SITEMAP_MALFORMED")).toBe(true);
  });
});

describe("linkHeaderCanonical", () => {
  it("parses a canonical Link header", () => {
    expect(linkHeaderCanonical('<https://x.com/a>; rel="canonical"', "https://x.com/")).toBe("https://x.com/a");
    expect(linkHeaderCanonical('<https://x.com/a>; rel="next"', "https://x.com/")).toBeNull();
    expect(linkHeaderCanonical(null, "https://x.com/")).toBeNull();
  });
});
