import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sha256Hex, isPlainText, canonicalHostIssue, runSmoke } from "./smoke";
import { startFixtureServer, type RunningFixtureServer } from "../../../tests/helpers/fixture-server.mjs";

describe("pure helpers", () => {
  it("sha256Hex is stable", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("isPlainText recognizes text/plain", () => {
    expect(isPlainText("text/plain; charset=utf-8")).toBe(true);
    expect(isPlainText("text/html")).toBe(false);
    expect(isPlainText(null)).toBe(false);
  });
  it("canonicalHostIssue flags staging and foreign hosts", () => {
    expect(canonicalHostIssue("https://staging.example.com/a", "example.com")).toBe("staging");
    expect(canonicalHostIssue("https://other.com/a", "example.com")).toBe("foreign");
    expect(canonicalHostIssue("https://example.com/a", "example.com")).toBeNull();
  });
});

describe("post-deploy-smoke (URL mode, live fixture server)", () => {
  let server: RunningFixtureServer;
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(async () => {
    await server.close();
  });

  it("passes a clean production deploy", async () => {
    const report = await runSmoke({
      baseUrl: `${server.origin}/good`,
      userAgent: "Googlebot",
      strict: false,
      criticalUrls: [
        { url: "page-1.html", expectedStatus: 200 },
        { url: "page-2.html", expectedStatus: 200 },
      ],
      alsoCheck: [],
    });
    expect(report.ok, report.toText()).toBe(true);
  });

  it("catches the catch-all robots de-indexing on a bad deploy", async () => {
    const report = await runSmoke({
      baseUrl: `${server.origin}/broken`,
      userAgent: "Googlebot",
      strict: false,
      criticalUrls: [{ url: "noindex-page.html", expectedStatus: 200 }],
      alsoCheck: [],
    });
    expect(report.ok).toBe(false);
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes).toContain("SMOKE_ROBOTS_CATCHALL");
    expect(codes).toContain("SMOKE_NOINDEX");
  });

  it("flags a robots.txt hash mismatch (production drift)", async () => {
    const report = await runSmoke({
      baseUrl: `${server.origin}/good`,
      userAgent: "Googlebot",
      strict: false,
      expectedHash: "deadbeef",
      criticalUrls: [],
      alsoCheck: [],
    });
    expect(report.findings.some((f) => f.code === "SMOKE_ROBOTS_HASH")).toBe(true);
  });

  it("flags a critical URL that returns the wrong status", async () => {
    const report = await runSmoke({
      baseUrl: `${server.origin}/broken`,
      userAgent: "Googlebot",
      strict: false,
      criticalUrls: [{ url: "missing.html", expectedStatus: 200 }],
      alsoCheck: [],
    });
    expect(report.findings.some((f) => f.code === "SMOKE_URL_STATUS")).toBe(true);
  });
});
