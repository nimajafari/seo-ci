import { describe, it, expect } from "vitest";
import {
  normalizeUrl,
  urlsEquivalent,
  matchesCanonicalForm,
  looksLikeStagingHost,
  hostOf,
} from "./url";

describe("normalizeUrl", () => {
  it("drops default ports and fragments, lowercases host", () => {
    expect(normalizeUrl("https://Example.com:443/a#frag")).toBe("https://example.com/a");
    expect(normalizeUrl("http://example.com:80/")).toBe("http://example.com/");
  });
});

describe("urlsEquivalent", () => {
  it("treats trailing slash as equal under 'any'", () => {
    expect(urlsEquivalent("https://x.com/a", "https://x.com/a/", "any")).toBe(true);
  });
  it("distinguishes trailing slash under a strict form", () => {
    expect(urlsEquivalent("https://x.com/a", "https://x.com/a/", "trailing_slash")).toBe(false);
  });
  it("never folds host or scheme", () => {
    expect(urlsEquivalent("https://x.com/a", "https://www.x.com/a")).toBe(false);
    expect(urlsEquivalent("http://x.com/a", "https://x.com/a")).toBe(false);
  });
  it("folds /index.html to /", () => {
    expect(urlsEquivalent("https://x.com/index.html", "https://x.com/")).toBe(true);
  });
});

describe("matchesCanonicalForm", () => {
  it("checks trailing-slash policy and exempts root", () => {
    expect(matchesCanonicalForm("https://x.com/a/", "trailing_slash")).toBe(true);
    expect(matchesCanonicalForm("https://x.com/a", "trailing_slash")).toBe(false);
    expect(matchesCanonicalForm("https://x.com/a", "no_trailing_slash")).toBe(true);
    expect(matchesCanonicalForm("https://x.com/", "trailing_slash")).toBe(true);
    expect(matchesCanonicalForm("https://x.com/a", "any")).toBe(true);
  });
});

describe("looksLikeStagingHost", () => {
  it("flags common non-production hosts", () => {
    expect(looksLikeStagingHost("staging.example.com")).toBe(true);
    expect(looksLikeStagingHost("my-app.vercel.app")).toBe(true);
    expect(looksLikeStagingHost("localhost")).toBe(true);
    expect(looksLikeStagingHost("www.example.com")).toBe(false);
  });
});

describe("hostOf", () => {
  it("returns hostname or null", () => {
    expect(hostOf("https://x.com:8080/a")).toBe("x.com");
    expect(hostOf("not a url")).toBeNull();
  });
});
