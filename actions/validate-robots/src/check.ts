// Pure robots.txt gate logic — no GitHub Actions runtime, no I/O. Given the
// file contents plus the URLs that must (and must not) be crawlable, it returns
// a Report. The action wrapper in index.ts handles fetching and wiring.
import { Report } from "../../../src/lib/report";
import {
  createRobots,
  isUrlAllowed,
  parseRobotsStructure,
  hasCatchAllDisallow,
  crawlDelayFor,
  blockedAssetPaths,
  rootBlockedFor,
} from "../../../src/lib/robots";

export interface RobotsCheckInput {
  /** Raw robots.txt contents. */
  content: string;
  /** The URL the robots.txt lives at (used to resolve relative target paths). */
  robotsUrl: string;
  /** Origin against which bare-path targets are resolved. */
  origin: string;
  allowed: string[];
  blocked: string[];
  userAgent: string;
  strict: boolean;
  /** Opt in to a legitimate site-wide `Disallow: /` (e.g. a private app). */
  allowCatchallDisallow: boolean;
  /** HTTP status the robots.txt was served with (URL mode only). */
  httpStatus?: number;
}

function resolveTarget(target: string, origin: string): string | null {
  try {
    return new URL(target, origin).toString();
  } catch {
    return null;
  }
}

function isGoogleAgent(ua: string): boolean {
  return /googlebot|google/i.test(ua);
}

export function checkRobots(input: RobotsCheckInput): Report {
  const report = new Report({ name: "validate-robots", strict: input.strict });
  const { robotsUrl, origin, userAgent, httpStatus } = input;
  let content = input.content;

  // How Google treats an unsuccessful robots.txt fetch (RFC 9309 §2.3.1):
  //   5xx / 429 → the whole site is treated as DISALLOWED — a de-indexing outage.
  //   other 4xx → as if no robots.txt exists — everything is crawlable.
  if (httpStatus !== undefined && (httpStatus >= 500 || httpStatus === 429)) {
    report.error(
      "ROBOTS_SERVER_ERROR",
      `robots.txt returned HTTP ${httpStatus}; Google treats this as disallowing the entire site`,
      robotsUrl,
      { status: httpStatus },
    );
    return report;
  }
  if (httpStatus !== undefined && httpStatus >= 400) {
    report.warn(
      "ROBOTS_NOT_FOUND",
      `robots.txt returned HTTP ${httpStatus}; crawlers treat the site as fully crawlable`,
      robotsUrl,
      { status: httpStatus },
    );
    content = ""; // never parse the error page as robots rules
  }

  const structure = parseRobotsStructure(content);
  const robots = createRobots(robotsUrl, content);

  if (structure.hasBom) {
    report.warn(
      "ROBOTS_BOM",
      "robots.txt starts with a UTF-8 BOM; some crawlers ignore the first directive",
      robotsUrl,
    );
  }

  // The de-indexing catastrophe: a site-wide Disallow that applies to the agent.
  const catchAll = hasCatchAllDisallow(structure);
  const rootBlocked = rootBlockedFor(robots, robotsUrl, userAgent);
  if (!input.allowCatchallDisallow) {
    if (catchAll) {
      report.error(
        "ROBOTS_CATCHALL_DISALLOW",
        "`Disallow: /` under `User-agent: *` blocks the entire site for all crawlers",
        robotsUrl,
      );
    } else if (rootBlocked) {
      report.error(
        "ROBOTS_ROOT_BLOCKED",
        `Site root is disallowed for ${userAgent}; this de-indexes the site`,
        robotsUrl,
      );
    }
  }

  // Google ignores Crawl-delay; targeting it signals a misunderstanding.
  if (isGoogleAgent(userAgent)) {
    const delay = crawlDelayFor(structure, userAgent);
    if (delay !== undefined) {
      report.warn(
        "ROBOTS_CRAWL_DELAY",
        `Crawl-delay: ${delay} applies to ${userAgent}, but Google ignores Crawl-delay`,
        robotsUrl,
      );
    }
  }

  // Blocking CSS/JS prevents Google from rendering the page correctly.
  const blockedAssets = blockedAssetPaths(robots, robotsUrl, userAgent);
  if (blockedAssets.length > 0) {
    report.warn(
      "ROBOTS_BLOCKED_ASSETS",
      `Rendering assets are blocked for ${userAgent}: ${blockedAssets.join(", ")}`,
      robotsUrl,
      { blockedAssets },
    );
  }

  // Assertions: URLs that MUST be crawlable.
  for (const target of input.allowed) {
    const url = resolveTarget(target, origin);
    if (!url) {
      report.error("ROBOTS_BAD_TARGET", `Could not parse allowed target: ${target}`);
      continue;
    }
    if (!isUrlAllowed(robots, url, userAgent)) {
      report.error(
        "ROBOTS_ALLOWED_BLOCKED",
        `URL must be crawlable but robots.txt blocks it for ${userAgent}`,
        url,
      );
    }
  }

  // Assertions: URLs that MUST be blocked.
  for (const target of input.blocked) {
    const url = resolveTarget(target, origin);
    if (!url) {
      report.error("ROBOTS_BAD_TARGET", `Could not parse blocked target: ${target}`);
      continue;
    }
    if (isUrlAllowed(robots, url, userAgent)) {
      report.error(
        "ROBOTS_BLOCKED_CRAWLABLE",
        `URL must be blocked but robots.txt allows it for ${userAgent}`,
        url,
      );
    }
  }

  if (structure.sitemaps.length === 0) {
    report.notice("ROBOTS_NO_SITEMAP", "robots.txt declares no Sitemap directive", robotsUrl);
  }

  return report;
}
