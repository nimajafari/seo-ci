import { describe, it, expect } from "vitest";
import {
  parseSitemap,
  parseXmlSafe,
  assertXmlSafe,
  isValidW3CDatetime,
  XmlSecurityError,
  XmlParseError,
} from "./xml";

const URLSET = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://x.com/a</loc><lastmod>2026-01-02</lastmod></url>
  <url><loc>https://x.com/b</loc></url>
</urlset>`;

const INDEX = `<?xml version="1.0"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://x.com/s1.xml</loc></sitemap>
  <sitemap><loc>https://x.com/s2.xml</loc></sitemap>
</sitemapindex>`;

describe("parseSitemap", () => {
  it("parses a urlset with single and multiple urls", () => {
    const p = parseSitemap(URLSET);
    expect(p.kind).toBe("urlset");
    expect(p.entries.map((e) => e.loc)).toEqual(["https://x.com/a", "https://x.com/b"]);
    expect(p.entries[0].lastmod).toBe("2026-01-02");
  });

  it("normalizes a single-url sitemap to an array", () => {
    const one = `<urlset><url><loc>https://x.com/only</loc></url></urlset>`;
    expect(parseSitemap(one).entries).toHaveLength(1);
  });

  it("parses a sitemap index", () => {
    const p = parseSitemap(INDEX);
    expect(p.kind).toBe("sitemapindex");
    expect(p.entries).toHaveLength(2);
  });

  it("throws on an unrecognized root", () => {
    expect(() => parseSitemap("<rss></rss>")).toThrow(XmlParseError);
  });
});

describe("XML hardening", () => {
  it("rejects DOCTYPE (XXE vector)", () => {
    const evil = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><urlset/>`;
    expect(() => assertXmlSafe(evil)).toThrow(XmlSecurityError);
    expect(() => parseXmlSafe(evil)).toThrow(XmlSecurityError);
  });

  it("rejects standalone ENTITY declarations", () => {
    expect(() => assertXmlSafe(`<!ENTITY x "y"><urlset/>`)).toThrow(XmlSecurityError);
  });

  it("accepts ordinary sitemap XML", () => {
    expect(() => assertXmlSafe(URLSET)).not.toThrow();
  });
});

describe("isValidW3CDatetime", () => {
  it("accepts valid W3C datetimes", () => {
    for (const v of [
      "2026",
      "2026-01",
      "2026-01-02",
      "2028-02-29",
      "2026-01-02T10:00Z",
      "2026-01-02T10:00:00Z",
      "2026-01-02T10:00:00.123+01:00",
    ]) {
      expect(isValidW3CDatetime(v)).toBe(true);
    }
  });
  it("rejects malformed or impossible dates", () => {
    for (const v of [
      "2026/01/02",
      "Jan 2 2026",
      "2026-13-99",
      "not-a-date",
      "2026-02-30", // impossible calendar day
      "2025-02-29", // not a leap year
      "2026-04-31",
      "2026-01-02T10:00", // time without a timezone designator
      "2026-01-02T25:00:00Z",
    ]) {
      expect(isValidW3CDatetime(v)).toBe(false);
    }
  });
});
