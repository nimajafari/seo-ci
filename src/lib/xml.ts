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

// W3C Datetime profile (https://www.w3.org/TR/NOTE-datetime): YYYY, YYYY-MM,
// YYYY-MM-DD, or a full date plus hh:mm[:ss[.s]] — and when a time is given,
// a timezone designator is mandatory. The regex makes the designator optional
// so a missing one can be reported separately (see classifyW3CDatetime).
const W3C_DATETIME_RE =
  /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-](\d{2}):(\d{2}))?)?)?)?$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export type W3CDatetimeClass = "valid" | "no-timezone" | "invalid";

/**
 * Classify a <lastmod>. "no-timezone" is a time given without a timezone
 * designator: off-spec, but common and tolerated by Google, so callers can
 * treat it more leniently than an impossible or unparseable value.
 */
export function classifyW3CDatetime(value: string): W3CDatetimeClass {
  const m = W3C_DATETIME_RE.exec(value);
  if (!m || !componentsInRange(m)) return "invalid";
  return m[4] !== undefined && m[7] === undefined ? "no-timezone" : "valid";
}

/** Validate a <lastmod> against the W3C Datetime profile sitemaps require. */
export function isValidW3CDatetime(value: string): boolean {
  return classifyW3CDatetime(value) === "valid";
}

function componentsInRange(m: RegExpExecArray): boolean {
  const [, y, mo, d, hh, mm, ss, , tzh, tzm] = m;
  const year = Number(y);
  if (mo !== undefined) {
    const month = Number(mo);
    if (month < 1 || month > 12) return false;
    if (d !== undefined) {
      const day = Number(d);
      if (day < 1 || day > daysInMonth(year, month)) return false;
    }
  }
  if (hh !== undefined && (Number(hh) > 23 || Number(mm) > 59)) return false;
  if (ss !== undefined && Number(ss) > 59) return false;
  if (tzh !== undefined && (Number(tzh) > 23 || Number(tzm) > 59)) return false;
  return true;
}
