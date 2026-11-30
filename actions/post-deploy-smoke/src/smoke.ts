// post-deploy-smoke: assert what PRODUCTION actually serves, after the deploy.
// The build artifact can be perfect while production drifts — a CDN strips a
// header, host routing is wrong, or a `noindex` leaks from a preview env. This
// gate fetches the live site and checks the things that quietly de-index.
import { createHash } from "node:crypto";
import { Report } from "../../../src/lib/report";
import { fetchResource } from "../../../src/lib/http";
import { createRobots, rootBlockedFor, hasCatchAllDisallow, parseRobotsStructure, isUrlAllowed } from "../../../src/lib/robots";
import { extractHtmlCanonical, extractMetaRobots } from "../../../src/lib/html";
import { looksLikeStagingHost, hostOf } from "../../../src/lib/url";
import { parseXRobotsTag, parseLinkCanonical } from "../../../src/lib/headers";

export interface CriticalUrl {
  url: string;
  expectedStatus: number;
}

export interface SmokeOptions {
  baseUrl: string;
  userAgent: string;
  strict: boolean;
  expectedHash?: string;
  criticalUrls: CriticalUrl[];
  alsoCheck: string[];
}

// ---- Pure helpers (unit-tested) -------------------------------------------

export function sha256Hex(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export function isPlainText(contentType: string | null): boolean {
  return !!contentType && contentType.toLowerCase().includes("text/plain");
}

export type CanonicalHostIssue = "staging" | "foreign" | null;

/** Is a page's canonical host sane relative to the production base host? */
export function canonicalHostIssue(canonical: string, baseHost: string | null): CanonicalHostIssue {
  const host = hostOf(canonical);
  if (!host) return null;
  if (looksLikeStagingHost(host)) return "staging";
  if (baseHost && host !== baseHost) return "foreign";
  return null;
}

function withTrailingSlash(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

// ---- Orchestration --------------------------------------------------------

export async function runSmoke(opts: SmokeOptions): Promise<Report> {
  const report = new Report({ name: "post-deploy-smoke", strict: opts.strict });
  const base = withTrailingSlash(opts.baseUrl);
  const baseHost = hostOf(base);

  await checkRobots(report, base, opts, /* primary */ true);
  for (const alt of opts.alsoCheck) {
    await checkRobots(report, withTrailingSlash(alt), opts, /* primary */ false);
  }

  const robots = await loadRobotsChecker(base, opts.userAgent);

  for (const critical of opts.criticalUrls) {
    const url = safeResolve(critical.url, base);
    await checkCriticalUrl(report, url, critical.expectedStatus, baseHost, robots, opts);
  }

  return report;
}

async function checkRobots(report: Report, base: string, opts: SmokeOptions, primary: boolean): Promise<void> {
  const robotsUrl = safeResolve("robots.txt", base);
  let res;
  try {
    res = await fetchResource(robotsUrl, { userAgent: opts.userAgent });
  } catch (err) {
    report.error("SMOKE_ROBOTS_UNREACHABLE", `robots.txt unreachable: ${String(err)}`, robotsUrl);
    return;
  }
  if (res.status !== 200) {
    report.error("SMOKE_ROBOTS_UNREACHABLE", `robots.txt returned HTTP ${res.status}`, robotsUrl);
    return;
  }
  if (!isPlainText(res.headers.get("content-type"))) {
    report.error("SMOKE_ROBOTS_CONTENT_TYPE", `robots.txt served as "${res.headers.get("content-type")}", expected text/plain`, robotsUrl);
  }

  const robots = createRobots(robotsUrl, res.body);
  const structure = parseRobotsStructure(res.body);
  if (hasCatchAllDisallow(structure) || rootBlockedFor(robots, robotsUrl, opts.userAgent)) {
    const code = primary ? "SMOKE_ROBOTS_CATCHALL" : "SMOKE_ALT_HOST_CATCHALL";
    report.error(code, `Production robots.txt blocks ${opts.userAgent} at the site root — the deploy de-indexed the site`, robotsUrl);
  }

  if (primary && opts.expectedHash) {
    const actual = sha256Hex(res.body);
    if (actual.toLowerCase() !== opts.expectedHash.toLowerCase()) {
      report.error("SMOKE_ROBOTS_HASH", `robots.txt sha256 ${actual} != expected ${opts.expectedHash} (production drift)`, robotsUrl);
    }
  }
}

async function loadRobotsChecker(base: string, userAgent: string) {
  try {
    const robotsUrl = safeResolve("robots.txt", base);
    const res = await fetchResource(robotsUrl, { userAgent });
    if (res.status !== 200) return null;
    return createRobots(robotsUrl, res.body);
  } catch {
    return null;
  }
}

async function checkCriticalUrl(
  report: Report,
  url: string,
  expectedStatus: number,
  baseHost: string | null,
  robots: ReturnType<typeof createRobots> | null,
  opts: SmokeOptions,
): Promise<void> {
  let res;
  try {
    res = await fetchResource(url, { userAgent: opts.userAgent });
  } catch (err) {
    report.error("SMOKE_URL_STATUS", `Critical URL unreachable: ${String(err)}`, url);
    return;
  }
  if (res.status !== expectedStatus) {
    report.error("SMOKE_URL_STATUS", `Critical URL returned HTTP ${res.status}, expected ${expectedStatus}`, url);
    return;
  }
  if (expectedStatus !== 200) return; // only indexable 200s get the SEO checks

  if (robots && !isUrlAllowed(robots, url, opts.userAgent)) {
    report.error("SMOKE_ROBOTS_BLOCKED", `Indexable critical URL is blocked by production robots.txt for ${opts.userAgent}`, url);
  }

  if (extractMetaRobots(res.body, opts.userAgent).noindex || parseXRobotsTag(res.headers.get("x-robots-tag"), opts.userAgent).noindex) {
    report.error("SMOKE_NOINDEX", "Indexable URL serves noindex in production (header or meta) — likely leaked from a preview env", url);
  }

  const canonical = extractHtmlCanonical(res.body, res.url) ?? parseLinkCanonical(res.headers.get("link"), res.url);
  if (!canonical) {
    report.warn("SMOKE_CANONICAL_MISSING", "Indexable URL has no canonical in production", url);
  } else {
    const issue = canonicalHostIssue(canonical, baseHost);
    if (issue === "staging") {
      report.error("SMOKE_CANONICAL_STAGING", `Canonical points at a staging/preview host (${canonical}) — preview env leaked to production`, url);
    } else if (issue === "foreign") {
      report.warn("SMOKE_CANONICAL_HOST", `Canonical host differs from the production host (${canonical})`, url);
    }
  }
}

function safeResolve(target: string, base: string): string {
  try {
    return new URL(target, base).toString();
  } catch {
    return target;
  }
}
