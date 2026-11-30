import { describe, it, expect } from "vitest";
import { checkRobots, type RobotsCheckInput } from "./check";

const base: Omit<RobotsCheckInput, "content"> = {
  robotsUrl: "https://example.com/robots.txt",
  origin: "https://example.com",
  allowed: [],
  blocked: [],
  userAgent: "Googlebot",
  strict: false,
  allowCatchallDisallow: false,
};

function run(content: string, over: Partial<RobotsCheckInput> = {}) {
  return checkRobots({ ...base, content, ...over });
}

describe("validate-robots: catch-all disallow", () => {
  it("fails on `Disallow: /` under `*`", () => {
    const r = run("User-agent: *\nDisallow: /\n");
    expect(r.ok).toBe(false);
    expect(r.findings.some((f) => f.code === "ROBOTS_CATCHALL_DISALLOW")).toBe(true);
  });

  it("does NOT fail when a catch-all is scoped to a single bot", () => {
    const r = run("User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin/\n");
    expect(r.ok).toBe(true);
  });

  it("can be opted into for a private app", () => {
    const r = run("User-agent: *\nDisallow: /\n", { allowCatchallDisallow: true });
    expect(r.findings.some((f) => f.code === "ROBOTS_CATCHALL_DISALLOW")).toBe(false);
  });

  it("catches a root block scoped to the evaluated agent", () => {
    const r = run("User-agent: Googlebot\nDisallow: /\n");
    expect(r.ok).toBe(false);
    expect(r.findings.some((f) => f.code === "ROBOTS_ROOT_BLOCKED")).toBe(true);
  });
});

describe("validate-robots: allow/deny assertions (wildcard-aware)", () => {
  it("fails when a must-be-crawlable URL is blocked", () => {
    const r = run("User-agent: *\nDisallow: /products/\n", { allowed: ["/products/widget"] });
    expect(r.findings.some((f) => f.code === "ROBOTS_ALLOWED_BLOCKED")).toBe(true);
  });

  it("fails when a must-be-blocked URL is crawlable", () => {
    const r = run("User-agent: *\nDisallow: /admin/\n", { blocked: ["/public/page"] });
    expect(r.findings.some((f) => f.code === "ROBOTS_BLOCKED_CRAWLABLE")).toBe(true);
  });

  it("honors $ and * wildcards (the urllib.robotparser blind spot)", () => {
    const content = "User-agent: *\nDisallow: /*.pdf$\n";
    const blockedOk = run(content, { blocked: ["/files/report.pdf"] });
    expect(blockedOk.ok).toBe(true);
    const allowedFail = run(content, { allowed: ["/files/report.pdf"] });
    expect(allowedFail.findings.some((f) => f.code === "ROBOTS_ALLOWED_BLOCKED")).toBe(true);
  });
});

describe("validate-robots: warnings", () => {
  it("warns on a BOM", () => {
    const r = run("﻿User-agent: *\nDisallow: /admin/\n");
    expect(r.findings.some((f) => f.code === "ROBOTS_BOM")).toBe(true);
    expect(r.ok).toBe(true); // warning only
  });

  it("warns on Crawl-delay aimed at Googlebot", () => {
    const r = run("User-agent: *\nCrawl-delay: 10\nDisallow: /admin/\n");
    expect(r.findings.some((f) => f.code === "ROBOTS_CRAWL_DELAY")).toBe(true);
  });

  it("warns on blocked CSS/JS assets", () => {
    const r = run("User-agent: *\nDisallow: /assets/\n");
    expect(r.findings.some((f) => f.code === "ROBOTS_BLOCKED_ASSETS")).toBe(true);
  });

  it("escalates warnings to failures in strict mode", () => {
    const r = run("﻿User-agent: *\nDisallow: /admin/\n", { strict: true });
    expect(r.ok).toBe(false);
  });
});

describe("validate-robots: clean file", () => {
  it("passes a sane robots.txt", () => {
    const content =
      "User-agent: *\nDisallow: /admin/\nDisallow: /cart/\nSitemap: https://example.com/sitemap.xml\n";
    const r = run(content, { allowed: ["/products/x"], blocked: ["/admin/secret"] });
    expect(r.ok).toBe(true);
    expect(r.counts().errors).toBe(0);
  });
});

describe("robots.txt fetch status (RFC 9309)", () => {
  it("fails on a 5xx — Google treats it as disallow-all", () => {
    const r = checkRobots({ ...base, content: "<html>Bad gateway</html>", httpStatus: 503 });
    expect(r.ok).toBe(false);
    expect(r.findings.map((f) => f.code)).toEqual(["ROBOTS_SERVER_ERROR"]);
  });

  it("fails on a 429 the same way", () => {
    expect(checkRobots({ ...base, content: "", httpStatus: 429 }).ok).toBe(false);
  });

  it("warns on a 404 and evaluates as allow-all without parsing the error page", () => {
    const r = checkRobots({
      ...base,
      content: "User-agent: *\nDisallow: /\n", // must be ignored
      httpStatus: 404,
      blocked: ["/admin/"],
    });
    const codes = r.findings.map((f) => f.code);
    expect(codes).toContain("ROBOTS_NOT_FOUND");
    expect(codes).not.toContain("ROBOTS_CATCHALL_DISALLOW");
    expect(codes).toContain("ROBOTS_BLOCKED_CRAWLABLE"); // /admin/ is now crawlable
  });
});
