// Sitemap audit orchestration: recursively walks a sitemap (or sitemap-index),
// then for a sample of URLs verifies status, robots allowance, indexability,
// and canonical agreement. Network I/O goes through the shared http helpers so
// the URL-mode tests can point this at the local fixture server.
import { Report } from "../../../src/lib/report";
import { loadResource, fetchResource, fetchManual, isUrl } from "../../../src/lib/http";
import { parseSitemap, XmlSecurityError, XmlParseError } from "../../../src/lib/xml";
import { createRobots, isUrlAllowed, type RobotsChecker } from "../../../src/lib/robots";
import { extractHtmlCanonical, extractMetaRobots } from "../../../src/lib/html";
import { hostOf, type CanonicalForm } from "../../../src/lib/url";
import { parseLinkCanonical } from "../../../src/lib/headers";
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
} from "./checks";

export interface SitemapAuditOptions {
  sample: number; // 0 = all
  canonicalForm: CanonicalForm;
  maxRedirectHops: number;
  userAgent: string;
  strict: boolean;
  /** Pre-supplied robots.txt (file mode); otherwise fetched from the origin. */
  robotsContent?: string;
  /**
   * Production site URL. In file mode it is the host sitemap URLs must live on
   * and the origin robots.txt rules are evaluated against. Without it, file mode
   * infers the host from the first <loc>. Ignored in URL mode.
   */
  siteUrl?: string;
}

const MAX_DEPTH = 4;

export async function auditSitemap(sitemap: string, opts: SitemapAuditOptions): Promise<Report> {
  const report = new Report({ name: "audit-sitemap", strict: opts.strict });
  // URL mode: the sitemap's own host. File mode: --site-url, else inferred from
  // the first <loc> (see processSitemap). Never a placeholder host — that would
  // flag every real URL as foreign and silently disable robots matching.
  const rootHost = isUrl(sitemap) ? hostOf(sitemap) : opts.siteUrl ? hostOf(opts.siteUrl) : null;
  const ctx: Ctx = { report, robots: null, rootHost, opts, seen: new Set<string>() };

  if (!isUrl(sitemap) && opts.robotsContent != null && !rootHost) {
    // Defer: robots rules need an origin, which we infer from the first <loc>.
    ctx.pendingRobots = opts.robotsContent;
  } else {
    ctx.robots = await loadRobots(sitemap, opts);
  }

  await processSitemap(sitemap, 0, ctx);
  return report;
}

interface Ctx {
  report: Report;
  robots: RobotsChecker | null;
  rootHost: string | null;
  opts: SitemapAuditOptions;
  seen: Set<string>;
  /** File-mode robots.txt waiting for an inferred origin. */
  pendingRobots?: string;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

async function loadRobots(sitemap: string, opts: SitemapAuditOptions): Promise<RobotsChecker | null> {
  if (opts.robotsContent != null) {
    const base = isUrl(sitemap) ? sitemap : opts.siteUrl;
    return base ? createRobots(new URL("/robots.txt", base).toString(), opts.robotsContent) : null;
  }
  if (!isUrl(sitemap)) return null;
  try {
    const origin = new URL(sitemap).origin;
    const robotsUrl = `${origin}/robots.txt`;
    const res = await fetchResource(robotsUrl, { userAgent: opts.userAgent });
    if (res.status >= 400) return null;
    return createRobots(robotsUrl, res.body);
  } catch {
    return null;
  }
}

async function processSitemap(sitemap: string, depth: number, ctx: Ctx): Promise<void> {
  const { report } = ctx;
  if (depth > MAX_DEPTH) {
    report.error("SITEMAP_TOO_DEEP", `Sitemap nesting exceeds ${MAX_DEPTH} levels`, sitemap);
    return;
  }
  if (ctx.seen.has(sitemap)) return;
  ctx.seen.add(sitemap);

  let body: string;
  let bytes: Uint8Array;
  let contentType: string | null = null;
  try {
    const loaded = await loadResource(sitemap, { userAgent: ctx.opts.userAgent });
    body = loaded.body;
    bytes = loaded.bytes;
    if (loaded.fromUrl && loaded.result) {
      contentType = loaded.result.headers.get("content-type");
      if (loaded.result.status >= 400) {
        report.error("SITEMAP_UNREACHABLE", `Sitemap returned HTTP ${loaded.result.status}`, sitemap);
        return;
      }
    }
  } catch (err) {
    report.error("SITEMAP_FETCH_FAILED", `Could not load sitemap: ${String(err)}`, sitemap);
    return;
  }

  if (contentType !== null && !contentTypeIsXml(contentType)) {
    report.warn("SITEMAP_CONTENT_TYPE", `Unexpected Content-Type "${contentType}" for a sitemap`, sitemap);
  }
  if (exceedsSizeLimit(bytes.byteLength)) {
    report.error("SITEMAP_TOO_LARGE", `Sitemap exceeds the 50 MB uncompressed limit`, sitemap);
  }

  let parsed;
  try {
    parsed = parseSitemap(body);
  } catch (err) {
    if (err instanceof XmlSecurityError) {
      report.error("SITEMAP_XXE", err.message, sitemap);
    } else if (err instanceof XmlParseError) {
      report.error("SITEMAP_MALFORMED", `Malformed sitemap XML: ${err.message}`, sitemap);
    } else {
      report.error("SITEMAP_MALFORMED", `Could not parse sitemap: ${String(err)}`, sitemap);
    }
    return;
  }

  // File mode without --site-url: take the production host from the first <loc>.
  if (ctx.rootHost === null && !isUrl(sitemap)) {
    const firstOrigin = parsed.entries.map((e) => originOf(e.loc)).find((o): o is string => !!o);
    const firstHost = firstOrigin ? hostOf(firstOrigin) : null;
    if (firstOrigin && firstHost) {
      ctx.rootHost = firstHost;
      report.notice(
        "SITEMAP_HOST_INFERRED",
        `No site-url given; treating ${firstHost} (from the first <loc>) as the production host`,
        sitemap,
      );
      if (ctx.pendingRobots != null) {
        ctx.robots = createRobots(`${firstOrigin}/robots.txt`, ctx.pendingRobots);
        ctx.pendingRobots = undefined;
      }
    }
  }

  // Validate <lastmod> across all entries (cheap, do it for the whole set).
  for (const bad of invalidLastmods(parsed.entries)) {
    report.error("SITEMAP_LASTMOD_INVALID", `Invalid <lastmod> "${bad.lastmod}" (not a W3C datetime)`, bad.loc);
  }
  for (const loose of timezonelessLastmods(parsed.entries)) {
    report.warn(
      "SITEMAP_LASTMOD_NO_TIMEZONE",
      `<lastmod> "${loose.lastmod}" has a time but no timezone designator; crawlers must guess the offset`,
      loose.loc,
    );
  }

  if (parsed.kind === "sitemapindex") {
    for (const entry of parsed.entries) {
      const childUrl = resolveLoc(entry.loc, sitemap);
      await processSitemap(childUrl, depth + 1, ctx);
    }
    return;
  }

  // urlset
  if (exceedsUrlLimit(parsed.entries.length)) {
    report.error(
      "SITEMAP_TOO_MANY_URLS",
      `Sitemap has ${parsed.entries.length} URLs, over the 50,000 limit`,
      sitemap,
    );
  }
  if (looksLikeDeployTimestamp(parsed.entries)) {
    report.warn(
      "SITEMAP_DEPLOY_TIMESTAMP",
      "Most <lastmod> values are clustered in a tiny window — likely a deploy timestamp, not real change dates",
      sitemap,
    );
  }

  const sampleSize = ctx.opts.sample > 0 ? ctx.opts.sample : parsed.entries.length;
  const sampled = parsed.entries.slice(0, sampleSize);
  for (const entry of sampled) {
    await auditUrl(resolveLoc(entry.loc, sitemap), ctx);
  }
}

async function auditUrl(loc: string, ctx: Ctx): Promise<void> {
  const { report, robots, opts } = ctx;

  // Cross-host / staging URLs are flagged without fetching (avoids hitting the
  // real internet, and a staging URL in a production sitemap is the defect).
  const cls = classifyLocHost(loc, ctx.rootHost);
  if (cls.staging) {
    report.error("SITEMAP_STAGING_HOST", `Sitemap lists a staging/preview host (${cls.host})`, loc);
    return;
  }
  if (cls.foreign) {
    report.error("SITEMAP_FOREIGN_HOST", `Sitemap lists a different host (${cls.host}) than the sitemap itself`, loc);
    return;
  }

  if (robots && !isUrlAllowed(robots, loc, opts.userAgent)) {
    report.error("SITEMAP_ROBOTS_BLOCKED", `URL is in the sitemap but blocked by robots.txt for ${opts.userAgent}`, loc);
    return;
  }

  // Detect a redirect on the first hop without auto-following.
  let firstStatus: number;
  let firstLocation: string | null;
  try {
    const mr = await fetchManual(loc, { userAgent: opts.userAgent });
    firstStatus = mr.status;
    firstLocation = mr.location;
  } catch (err) {
    report.error("SITEMAP_URL_FETCH_FAILED", `Could not fetch URL: ${String(err)}`, loc);
    return;
  }

  if (firstStatus >= 300 && firstStatus < 400 && firstLocation) {
    if (opts.maxRedirectHops <= 0) {
      report.error("SITEMAP_URL_REDIRECT", `Sitemap URL redirects (HTTP ${firstStatus}); list the final URL instead`, loc, {
        redirectsTo: firstLocation,
      });
      return;
    }
    report.warn("SITEMAP_URL_REDIRECTS", `Sitemap URL redirects (HTTP ${firstStatus}); prefer the final URL`, loc, {
      redirectsTo: firstLocation,
    });
  } else if (firstStatus >= 400) {
    report.error("SITEMAP_URL_STATUS", `Sitemap URL returned HTTP ${firstStatus}`, loc);
    return;
  }

  // Fetch the (final) content for indexability + canonical checks.
  let res;
  try {
    res = await fetchResource(loc, { userAgent: opts.userAgent });
  } catch (err) {
    report.error("SITEMAP_URL_FETCH_FAILED", `Could not fetch URL body: ${String(err)}`, loc);
    return;
  }
  if (res.status !== 200) {
    report.error("SITEMAP_URL_STATUS", `Sitemap URL did not resolve to 200 (got ${res.status})`, loc);
    return;
  }

  if (headerSaysNoindex(res.headers.get("x-robots-tag"), opts.userAgent) || extractMetaRobots(res.body, opts.userAgent).noindex) {
    report.error("SITEMAP_NOINDEX", "Sitemap URL is marked noindex (header or meta) — it should not be in the sitemap", loc);
  }

  // Compare against where the URL actually landed: when redirects are allowed,
  // the destination page rightly canonicalizes to itself, not to `loc`.
  const finalUrl = res.url || loc;
  const canonical = extractHtmlCanonical(res.body, finalUrl) ?? parseLinkCanonical(res.headers.get("link"), finalUrl);
  if (canonical && !canonicalMatches(canonical, finalUrl, opts.canonicalForm)) {
    report.error("SITEMAP_CANONICAL_MISMATCH", `Sitemap URL canonicalizes to a different URL (${canonical})`, loc);
  }
}

function resolveLoc(loc: string, parentUrl: string): string {
  try {
    return new URL(loc, isUrl(parentUrl) ? parentUrl : undefined).toString();
  } catch {
    return loc;
  }
}

/** Kept for API compatibility; the shared parser lives in src/lib/headers. */
export { parseLinkCanonical as linkHeaderCanonical } from "../../../src/lib/headers";
