// robots.txt handling. URL allow/deny decisions go through the npm
// `robots-parser` package, which — unlike Python's urllib.robotparser —
// correctly implements Google's `*` and `$` wildcard semantics. A separate,
// line-based structural parser backs the group-level sanity checks (catch-all
// detection, crawl-delay targeting), because robots-parser does not expose the
// raw group structure.
//
// Fidelity note: `robots-parser` is a faithful JS implementation of the
// wildcard rules but is not Google's own C++ parser. For the last few percent
// of edge-case fidelity, wrap github.com/google/robotstxt instead (see the
// action README). For CI gating, robots-parser is the right tradeoff.
import robotsParser from "robots-parser";

export interface RobotsChecker {
  isAllowed(url: string, ua?: string): boolean | undefined;
  isDisallowed(url: string, ua?: string): boolean | undefined;
  getCrawlDelay(ua?: string): number | undefined;
  getSitemaps(): string[];
}

export function createRobots(baseUrl: string, content: string): RobotsChecker {
  return robotsParser(baseUrl, content) as unknown as RobotsChecker;
}

/** Default-allow semantics: an indeterminate answer means "crawlable". */
export function isUrlAllowed(robots: RobotsChecker, url: string, ua: string): boolean {
  const allowed = robots.isAllowed(url, ua);
  return allowed !== false;
}

export interface RobotsRule {
  type: "allow" | "disallow";
  path: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay?: number;
}

export interface RobotsStructure {
  hasBom: boolean;
  groups: RobotsGroup[];
  sitemaps: string[];
  host?: string;
}

/** Line-based group parser used purely for structural sanity checks. */
export function parseRobotsStructure(content: string): RobotsStructure {
  const hasBom = content.charCodeAt(0) === 0xfeff;
  const text = hasBom ? content.slice(1) : content;
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let host: string | undefined;

  let current: RobotsGroup | null = null;
  let expectingAgents = false; // consecutive User-agent lines share a group

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    switch (field) {
      case "user-agent": {
        if (!current || !expectingAgents) {
          current = { agents: [], rules: [] };
          groups.push(current);
          expectingAgents = true;
        }
        current.agents.push(value.toLowerCase());
        break;
      }
      case "allow":
      case "disallow": {
        if (!current) {
          current = { agents: ["*"], rules: [] };
          groups.push(current);
        }
        expectingAgents = false;
        current.rules.push({ type: field, path: value });
        break;
      }
      case "crawl-delay": {
        if (current) {
          expectingAgents = false;
          const n = Number(value);
          if (!Number.isNaN(n)) current.crawlDelay = n;
        }
        break;
      }
      case "sitemap": {
        if (value) sitemaps.push(value);
        break;
      }
      case "host": {
        if (!host && value) host = value;
        break;
      }
      default:
        break;
    }
  }

  return { hasBom, groups, sitemaps, host };
}

function groupMatchesAgent(group: RobotsGroup, agent: string): boolean {
  const a = agent.toLowerCase();
  return group.agents.some((g) => g === "*" || a.includes(g) || g.includes(a));
}

/** Is there a literal catch-all `Disallow: /` in the `*` group? */
export function hasCatchAllDisallow(structure: RobotsStructure): boolean {
  return structure.groups.some(
    (g) => g.agents.includes("*") && g.rules.some((r) => r.type === "disallow" && r.path.trim() === "/"),
  );
}

/** The crawl-delay that would apply to the given agent, if any. */
export function crawlDelayFor(structure: RobotsStructure, agent: string): number | undefined {
  const match = structure.groups.find((g) => groupMatchesAgent(g, agent) && g.crawlDelay !== undefined);
  return match?.crawlDelay;
}

const ASSET_PROBES = [
  "/assets/app.js",
  "/static/main.js",
  "/app.js",
  "/styles/main.css",
  "/main.css",
  "/css/site.css",
];

/** Sample asset URLs that the agent is blocked from — rendering-blocking. */
export function blockedAssetPaths(robots: RobotsChecker, baseUrl: string, ua: string): string[] {
  const origin = safeOrigin(baseUrl);
  if (!origin) return [];
  const blocked: string[] = [];
  for (const path of ASSET_PROBES) {
    if (robots.isDisallowed(origin + path, ua) === true) blocked.push(path);
  }
  return blocked;
}

/** Authoritative, real-parser check: is the site root blocked for `ua`? */
export function rootBlockedFor(robots: RobotsChecker, baseUrl: string, ua: string): boolean {
  const origin = safeOrigin(baseUrl);
  if (!origin) return false;
  return robots.isDisallowed(origin + "/", ua) === true;
}

function safeOrigin(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return null;
  }
}
