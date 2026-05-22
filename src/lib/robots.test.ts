import { describe, it, expect } from "vitest";
import {
  createRobots,
  isUrlAllowed,
  parseRobotsStructure,
  hasCatchAllDisallow,
  crawlDelayFor,
  blockedAssetPaths,
  rootBlockedFor,
} from "./robots";

const CATCHALL = `User-agent: *\nDisallow: /\n`;
const SCOPED = `User-agent: AdsBot-Google\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\n`;
const WILDCARD = `User-agent: *\nDisallow: /*?*sessionid=\nAllow: /public/\n`;

describe("wildcard URL matching (robots-parser, not urllib)", () => {
  it("honors * and $ wildcards that urllib.robotparser misses", () => {
    const r = createRobots("https://x.com/robots.txt", WILDCARD);
    expect(isUrlAllowed(r, "https://x.com/page?sessionid=abc", "Googlebot")).toBe(false);
    expect(isUrlAllowed(r, "https://x.com/page", "Googlebot")).toBe(true);
  });
});

describe("parseRobotsStructure", () => {
  it("detects a BOM", () => {
    expect(parseRobotsStructure("﻿User-agent: *\n").hasBom).toBe(true);
    expect(parseRobotsStructure("User-agent: *\n").hasBom).toBe(false);
  });

  it("groups consecutive user-agents and collects sitemaps", () => {
    const s = parseRobotsStructure(`User-agent: a\nUser-agent: b\nDisallow: /x\nSitemap: https://x.com/s.xml\n`);
    expect(s.groups[0].agents).toEqual(["a", "b"]);
    expect(s.sitemaps).toEqual(["https://x.com/s.xml"]);
  });

  it("starts a new group after rules", () => {
    const s = parseRobotsStructure(SCOPED);
    expect(s.groups).toHaveLength(2);
  });
});

describe("hasCatchAllDisallow", () => {
  it("flags Disallow: / under *", () => {
    expect(hasCatchAllDisallow(parseRobotsStructure(CATCHALL))).toBe(true);
  });
  it("does NOT flag a catch-all under a specific agent only", () => {
    // AdsBot-Google has Disallow: /, but * does not — site is still indexable.
    expect(hasCatchAllDisallow(parseRobotsStructure(SCOPED))).toBe(false);
  });
});

describe("rootBlockedFor (real-parser catch-all check)", () => {
  it("is true when Googlebot is blocked at root", () => {
    const r = createRobots("https://x.com/robots.txt", CATCHALL);
    expect(rootBlockedFor(r, "https://x.com/robots.txt", "Googlebot")).toBe(true);
  });
  it("is false when only a scoped agent is blocked", () => {
    const r = createRobots("https://x.com/robots.txt", SCOPED);
    expect(rootBlockedFor(r, "https://x.com/robots.txt", "Googlebot")).toBe(false);
  });
});

describe("crawlDelayFor", () => {
  it("reads a crawl-delay aimed at an agent", () => {
    const s = parseRobotsStructure(`User-agent: Googlebot\nCrawl-delay: 10\n`);
    expect(crawlDelayFor(s, "Googlebot")).toBe(10);
  });
});

describe("blockedAssetPaths", () => {
  it("reports blocked CSS/JS asset probes", () => {
    const r = createRobots("https://x.com/robots.txt", `User-agent: *\nDisallow: /assets/\n`);
    const blocked = blockedAssetPaths(r, "https://x.com/robots.txt", "Googlebot");
    expect(blocked).toContain("/assets/app.js");
  });
});
