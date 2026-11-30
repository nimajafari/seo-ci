import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

describe("audit-sitemap (file mode — the pre-deploy path)", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "seo-ci-sitemap-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function writeSitemap(locs: string[]): string {
    const path = join(dir, `sitemap-${Math.random().toString(36).slice(2)}.xml`);
    const urls = locs.map((l) => `<url><loc>${l}</loc></url>`).join("");
    writeFileSync(path, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
    return path;
  }

  it("infers the production host instead of flagging every URL as foreign", async () => {
    const path = writeSitemap([`${server.origin}/good/page-1.html`, `${server.origin}/good/page-2.html`]);
    const report = await auditSitemap(path, opts);
    expect(report.ok, report.toText()).toBe(true);
    expect(report.findings.some((f) => f.code === "SITEMAP_FOREIGN_HOST")).toBe(false);
    expect(report.findings.some((f) => f.code === "SITEMAP_HOST_INFERRED")).toBe(true);
  });

  it("flags a URL on a different host than site-url", async () => {
    const path = writeSitemap([`${server.origin}/good/page-1.html`]);
    const report = await auditSitemap(path, { ...opts, siteUrl: "https://www.example.org" });
    expect(report.findings.some((f) => f.code === "SITEMAP_FOREIGN_HOST")).toBe(true);
  });

  it("evaluates a local robots.txt against the real origin", async () => {
    const path = writeSitemap([`${server.origin}/admin/secret`]);
    const report = await auditSitemap(path, { ...opts, robotsContent: "User-agent: *\nDisallow: /admin/\n" });
    expect(report.findings.some((f) => f.code === "SITEMAP_ROBOTS_BLOCKED"), report.toText()).toBe(true);
  });

  it("compares canonicals against the redirect destination when redirects are allowed", async () => {
    const path = writeSitemap([`${server.origin}/good/old-page`]);
    const report = await auditSitemap(path, { ...opts, maxRedirectHops: 1 });
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain("SITEMAP_URL_REDIRECTS");
    expect(codes).not.toContain("SITEMAP_CANONICAL_MISMATCH");
  });
});

describe("linkHeaderCanonical", () => {
  it("parses a canonical Link header", () => {
    expect(linkHeaderCanonical('<https://x.com/a>; rel="canonical"', "https://x.com/")).toBe("https://x.com/a");
    expect(linkHeaderCanonical('<https://x.com/a>; rel="next"', "https://x.com/")).toBeNull();
    expect(linkHeaderCanonical(null, "https://x.com/")).toBeNull();
  });
});
