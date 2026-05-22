import { describe, it, expect } from "vitest";
import { Report } from "./report";

describe("Report", () => {
  it("passes with no findings", () => {
    const r = new Report({ name: "t" });
    expect(r.ok).toBe(true);
    expect(r.counts()).toEqual({ errors: 0, warnings: 0, notices: 0 });
  });

  it("fails on any error", () => {
    const r = new Report();
    r.warn("W", "a warning");
    r.error("E", "a problem", "http://x/");
    expect(r.ok).toBe(false);
    expect(r.counts().errors).toBe(1);
  });

  it("passes with warnings unless strict", () => {
    const lenient = new Report({ strict: false });
    lenient.warn("W", "w");
    expect(lenient.ok).toBe(true);

    const strict = new Report({ strict: true });
    strict.warn("W", "w");
    expect(strict.ok).toBe(false);
  });

  it("renders grep-able text with code and target", () => {
    const r = new Report({ name: "validate-robots" });
    r.error("ROBOTS_CATCHALL_DISALLOW", "blocks everyone", "/robots.txt");
    const text = r.toText();
    expect(text).toContain("ERROR");
    expect(text).toContain("[ROBOTS_CATCHALL_DISALLOW]");
    expect(text).toContain(":: /robots.txt");
  });

  it("merges sub-reports", () => {
    const a = new Report();
    a.error("E1", "one");
    const b = new Report();
    b.warn("W1", "two");
    a.merge(b);
    expect(a.findings).toHaveLength(2);
  });

  it("serializes a structured summary", () => {
    const r = new Report({ name: "t", strict: true });
    r.notice("N", "note");
    const parsed = JSON.parse(r.toJson());
    expect(parsed.strict).toBe(true);
    expect(parsed.findings[0].code).toBe("N");
  });
});
