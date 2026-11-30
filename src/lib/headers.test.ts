import { describe, it, expect } from "vitest";
import { parseXRobotsTag, parseLinkCanonical } from "./headers";

describe("parseXRobotsTag", () => {
  it("detects unscoped noindex / none", () => {
    expect(parseXRobotsTag("noindex").noindex).toBe(true);
    expect(parseXRobotsTag("none").noindex).toBe(true);
    expect(parseXRobotsTag("none").nofollow).toBe(true);
    expect(parseXRobotsTag("noarchive, nofollow").noindex).toBe(false);
    expect(parseXRobotsTag(null).noindex).toBe(false);
  });

  it("does not mistake valued directives for `none`", () => {
    expect(parseXRobotsTag("max-image-preview:none").noindex).toBe(false);
    expect(parseXRobotsTag("max-snippet:-1, max-image-preview:none, max-video-preview:-1").noindex).toBe(false);
  });

  it("applies agent-scoped directives only to that agent", () => {
    expect(parseXRobotsTag("bingbot: noindex", "Googlebot").noindex).toBe(false);
    expect(parseXRobotsTag("googlebot: noindex", "Googlebot").noindex).toBe(true);
    expect(parseXRobotsTag("bingbot: noindex", "bingbot").noindex).toBe(true);
  });

  it("keeps a scope in effect until the next agent prefix", () => {
    const h = "googlebot: nofollow, noindex, otherbot: noarchive";
    expect(parseXRobotsTag(h, "Googlebot").directives).toEqual(["nofollow", "noindex"]);
    expect(parseXRobotsTag(h, "otherbot").directives).toEqual(["noarchive"]);
  });

  it("matches a scope inside a full UA string", () => {
    const ua = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
    expect(parseXRobotsTag("googlebot: noindex", ua).noindex).toBe(true);
  });
});

describe("parseLinkCanonical", () => {
  it("parses quoted and unquoted rel values", () => {
    expect(parseLinkCanonical('<https://x.com/a>; rel="canonical"', "https://x.com/")).toBe("https://x.com/a");
    expect(parseLinkCanonical("<https://x.com/a>; rel=canonical", "https://x.com/")).toBe("https://x.com/a");
  });

  it("ignores non-canonical rels and picks canonical from a list", () => {
    expect(parseLinkCanonical('<https://x.com/a>; rel="next"', "https://x.com/")).toBeNull();
    const h = '<https://x.com/p2>; rel="next", <https://x.com/a>; rel="canonical"';
    expect(parseLinkCanonical(h, "https://x.com/")).toBe("https://x.com/a");
  });

  it("does not match rel=canonical-ish substrings", () => {
    expect(parseLinkCanonical('<https://x.com/a>; rel="noncanonical"', "https://x.com/")).toBeNull();
  });

  it("resolves relative targets and handles commas inside URLs", () => {
    expect(parseLinkCanonical('</a,b>; rel="canonical"', "https://x.com/z")).toBe("https://x.com/a,b");
  });

  it("returns null for an absent header", () => {
    expect(parseLinkCanonical(null, "https://x.com/")).toBeNull();
  });
});
