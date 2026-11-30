// Pure, network-free sitemap checks. The orchestration that fetches sitemaps
// and sampled URLs lives in ./audit.ts; everything here is directly unit-tested.
import { classifyW3CDatetime, type SitemapUrlEntry } from "../../../src/lib/xml";
import { parseXRobotsTag } from "../../../src/lib/headers";
import { urlsEquivalent, looksLikeStagingHost, hostOf, type CanonicalForm } from "../../../src/lib/url";

/** Sitemaps protocol hard limits. */
export const MAX_URLS = 50000;
export const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB

export function exceedsUrlLimit(count: number): boolean {
  return count > MAX_URLS;
}

export function exceedsSizeLimit(byteLength: number): boolean {
  return byteLength > MAX_UNCOMPRESSED_BYTES;
}

/** The entries whose <lastmod> is present but not a parseable, possible W3C datetime. */
export function invalidLastmods(entries: SitemapUrlEntry[]): SitemapUrlEntry[] {
  return entries.filter((e) => e.lastmod !== undefined && classifyW3CDatetime(e.lastmod) === "invalid");
}

/** The entries whose <lastmod> has a time but no timezone designator (off-spec, tolerated). */
export function timezonelessLastmods(entries: SitemapUrlEntry[]): SitemapUrlEntry[] {
  return entries.filter((e) => e.lastmod !== undefined && classifyW3CDatetime(e.lastmod) === "no-timezone");
}

/**
 * Deploy-timestamp smell: many URLs sharing a near-identical <lastmod> means
 * the field is a deploy timestamp, not real content-change dates — it lies to
 * crawlers about freshness. Requires several dated entries clustered tightly.
 */
export function looksLikeDeployTimestamp(entries: SitemapUrlEntry[], windowMs = 120_000): boolean {
  const times = entries
    .map((e) => e.lastmod)
    .filter((v): v is string => !!v && classifyW3CDatetime(v) !== "invalid")
    .map((v) => Date.parse(v))
    .filter((t) => !Number.isNaN(t));
  if (times.length < 3) return false;
  return Math.max(...times) - Math.min(...times) <= windowMs;
}

export interface LocClassification {
  host: string | null;
  /** A different host than the sitemap itself. */
  foreign: boolean;
  /** Host matches a staging/preview pattern. */
  staging: boolean;
}

export function classifyLocHost(loc: string, sitemapHost: string | null): LocClassification {
  const host = hostOf(loc);
  return {
    host,
    foreign: host != null && sitemapHost != null && host !== sitemapHost,
    staging: host != null && looksLikeStagingHost(host),
  };
}

/** Does the declared canonical agree with the sitemap URL under `form`? */
export function canonicalMatches(canonical: string, loc: string, form: CanonicalForm): boolean {
  return urlsEquivalent(canonical, loc, form);
}

/** Is the Content-Type acceptable for a sitemap (XML or gzip)? */
export function contentTypeIsXml(contentType: string | null): boolean {
  if (!contentType) return false;
  const ct = contentType.toLowerCase();
  return ct.includes("xml") || ct.includes("gzip");
}

/** Does an `X-Robots-Tag` header carry a noindex that applies to `userAgent`? */
export function headerSaysNoindex(xRobotsTag: string | null, userAgent = "googlebot"): boolean {
  return parseXRobotsTag(xRobotsTag, userAgent).noindex;
}
