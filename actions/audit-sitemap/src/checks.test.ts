import { describe, it, expect } from "vitest";
import {
  exceedsUrlLimit,
  exceedsSizeLimit,
  invalidLastmods,
  timezonelessLastmods,
  looksLikeDeployTimestamp,
  classifyLocHost,
  canonicalMatches,
  contentTypeIsXml,
  headerSaysNoindex,
  MAX_URLS,
  MAX_UNCOMPRESSED_BYTES,
} from "./checks";
import type { SitemapUrlEntry } from "../../../src/lib/xml";

const u = (loc: string, lastmod?: string): SitemapUrlEntry => ({ loc, lastmod });

describe("protocol limits", () => {
  it("flags > 50,000 URLs", () => {
    expect(exceedsUrlLimit(MAX_URLS)).toBe(false);
    expect(exceedsUrlLimit(MAX_URLS + 1)).toBe(true);
  });
  it("flags > 50 MB uncompressed", () => {
    expect(exceedsSizeLimit(MAX_UNCOMPRESSED_BYTES)).toBe(false);
    expect(exceedsSizeLimit(MAX_UNCOMPRESSED_BYTES + 1)).toBe(true);
  });
});

describe("invalidLastmods", () => {
  it("returns only entries with malformed lastmods", () => {
    const bad = invalidLastmods([u("/a", "2026-01-02"), u("/b", "last-tuesday"), u("/c")]);
    expect(bad.map((e) => e.loc)).toEqual(["/b"]);
  });
});

describe("looksLikeDeployTimestamp", () => {
  it("flags many lastmods clustered in a tiny window", () => {
    const t = "2026-05-22T13:00:0";
    expect(looksLikeDeployTimestamp([u("/a", `${t}0Z`), u("/b", `${t}1Z`), u("/c", `${t}2Z`)])).toBe(true);
  });
  it("does not flag lastmods spread across months", () => {
    expect(
      looksLikeDeployTimestamp([u("/a", "2026-01-02"), u("/b", "2026-02-15"), u("/c", "2026-03-20")]),
    ).toBe(false);
  });
});

describe("classifyLocHost", () => {
  it("flags foreign and staging hosts", () => {
    expect(classifyLocHost("https://staging.example.com/x", "example.com")).toMatchObject({
      foreign: true,
      staging: true,
    });
    expect(classifyLocHost("https://example.com/x", "example.com")).toMatchObject({
      foreign: false,
      staging: false,
    });
  });
});

describe("canonicalMatches", () => {
  it("respects the trailing-slash form", () => {
    expect(canonicalMatches("https://x.com/a/", "https://x.com/a", "any")).toBe(true);
    expect(canonicalMatches("https://x.com/a/", "https://x.com/a", "no_trailing_slash")).toBe(false);
  });
});

describe("contentTypeIsXml / headerSaysNoindex", () => {
  it("accepts xml and gzip content types", () => {
    expect(contentTypeIsXml("application/xml")).toBe(true);
    expect(contentTypeIsXml("application/gzip")).toBe(true);
    expect(contentTypeIsXml("text/html")).toBe(false);
    expect(contentTypeIsXml(null)).toBe(false);
  });
  it("detects noindex in X-Robots-Tag", () => {
    expect(headerSaysNoindex("noindex, nofollow")).toBe(true);
    expect(headerSaysNoindex("all")).toBe(false);
    expect(headerSaysNoindex(null)).toBe(false);
  });
});

describe("lastmod timezone leniency", () => {
  it("separates a missing timezone (warning) from an impossible date (error)", () => {
    const entries = [u("https://x.com/a", "2026-01-02T10:00:00"), u("https://x.com/b", "2026-02-30")];
    expect(invalidLastmods(entries).map((e) => e.loc)).toEqual(["https://x.com/b"]);
    expect(timezonelessLastmods(entries).map((e) => e.loc)).toEqual(["https://x.com/a"]);
  });
});

describe("headerSaysNoindex respects scope and valued directives", () => {
  it("ignores max-image-preview:none and other agents' noindex", () => {
    expect(headerSaysNoindex("max-image-preview:none")).toBe(false);
    expect(headerSaysNoindex("bingbot: noindex", "Googlebot")).toBe(false);
    expect(headerSaysNoindex("googlebot: noindex", "Googlebot")).toBe(true);
  });
});
