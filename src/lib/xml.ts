// Hardened sitemap XML parsing. Two layers of defense against XXE/SSRF:
//   1. We refuse outright any document containing a DOCTYPE or ENTITY
//      declaration (the vectors for entity-expansion and external-entity reads).
//   2. fast-xml-parser is configured with entity processing disabled, so even a
//      hypothetical entity reference is never expanded or dereferenced.
// fast-xml-parser has no DTD/external-entity loader at all, but rejecting the
// declarations explicitly keeps the guarantee obvious and grep-able.
import { XMLParser, XMLValidator } from "fast-xml-parser";

export class XmlSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XmlSecurityError";
  }
}

export class XmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XmlParseError";
  }
}

const DOCTYPE_RE = /<!DOCTYPE/i;
const ENTITY_RE = /<!ENTITY/i;

export function assertXmlSafe(xml: string): void {
  if (DOCTYPE_RE.test(xml)) {
    throw new XmlSecurityError("Refusing to parse XML containing a DOCTYPE declaration");
  }
  if (ENTITY_RE.test(xml)) {
    throw new XmlSecurityError("Refusing to parse XML containing an ENTITY declaration");
  }
}

const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
  htmlEntities: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => name === "url" || name === "sitemap",
});

export function parseXmlSafe(xml: string): any {
  assertXmlSafe(xml);
  // fast-xml-parser's parser is lenient (it tolerates unclosed tags), so check
  // well-formedness explicitly before parsing.
  const valid = XMLValidator.validate(xml, { allowBooleanAttributes: true });
  if (valid !== true) {
    throw new XmlParseError(valid.err?.msg ?? "Malformed XML");
  }
  try {
    return parser.parse(xml);
  } catch (err) {
    throw new XmlParseError(err instanceof Error ? err.message : String(err));
  }
}

export type SitemapKind = "urlset" | "sitemapindex";

export interface SitemapUrlEntry {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

export interface ParsedSitemap {
  kind: SitemapKind;
  entries: SitemapUrlEntry[];
}

function asString(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  // fast-xml-parser may hand back {"#text": "..."} for elements with attributes.
  if (typeof value === "object" && "#text" in (value as Record<string, unknown>)) {
    return String((value as Record<string, unknown>)["#text"]);
  }
  return undefined;
}

/**
 * Parse a sitemap or sitemap-index document into a normalized shape.
 * Throws XmlParseError when the root is neither <urlset> nor <sitemapindex>.
 */
export function parseSitemap(xml: string): ParsedSitemap {
  const doc = parseXmlSafe(xml);

  if (doc?.urlset) {
    const rows = Array.isArray(doc.urlset.url) ? doc.urlset.url : [];
    const entries: SitemapUrlEntry[] = [];
    for (const row of rows) {
      const loc = asString(row?.loc);
      if (!loc) continue;
      entries.push({
        loc: loc.trim(),
        lastmod: asString(row?.lastmod)?.trim(),
        changefreq: asString(row?.changefreq)?.trim(),
        priority: asString(row?.priority)?.trim(),
      });
    }
    return { kind: "urlset", entries };
  }

  if (doc?.sitemapindex) {
    const rows = Array.isArray(doc.sitemapindex.sitemap) ? doc.sitemapindex.sitemap : [];
    const entries: SitemapUrlEntry[] = [];
    for (const row of rows) {
      const loc = asString(row?.loc);
      if (!loc) continue;
      entries.push({ loc: loc.trim(), lastmod: asString(row?.lastmod)?.trim() });
    }
    return { kind: "sitemapindex", entries };
  }

  throw new XmlParseError("Root element is neither <urlset> nor <sitemapindex>");
}

const W3C_DATETIME_RE =
  /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/;

/** Validate a <lastmod> against the W3C Datetime profile sitemaps require. */
export function isValidW3CDatetime(value: string): boolean {
  if (!W3C_DATETIME_RE.test(value)) return false;
  const ts = Date.parse(value);
  return !Number.isNaN(ts);
}
