import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extractMetrics, evaluateBudgets, type Lhr, type Budgets } from "./budgets";

function lhr(rel: string): Lhr {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../../../fixtures/${rel}`, import.meta.url)), "utf8"));
}

const DEFAULT_BUDGETS: Budgets = { lcp: 2500, inp: 200, cls: 0.1, ttfb: 800 };

describe("extractMetrics", () => {
  it("pulls LCP/CLS/INP/TTFB from a good report", () => {
    const m = extractMetrics(lhr("good/lhr-good.json"));
    expect(m.lcp).toBe(1820);
    expect(m.cls).toBe(0.03);
    expect(m.inp).toBe(118);
    expect(m.ttfb).toBe(215);
    expect(m.missing).toEqual([]);
  });

  it("falls back to total-blocking-time for INP when no INP audit exists", () => {
    const m = extractMetrics({ audits: { "total-blocking-time": { numericValue: 90 } } });
    expect(m.inp).toBe(90);
  });

  it("records missing metrics", () => {
    const m = extractMetrics({ audits: {} });
    expect(m.missing.sort()).toEqual(["cls", "inp", "lcp", "ttfb"]);
  });
});

describe("evaluateBudgets", () => {
  it("passes a good report under default budgets", () => {
    const report = evaluateBudgets(extractMetrics(lhr("good/lhr-good.json")), DEFAULT_BUDGETS, { strict: false });
    expect(report.ok, report.toText()).toBe(true);
  });

  it("fails a bad report and flags every exceeded metric", () => {
    const report = evaluateBudgets(extractMetrics(lhr("broken/lhr-bad.json")), DEFAULT_BUDGETS, { strict: false });
    expect(report.ok).toBe(false);
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes).toContain("LH_LCP_BUDGET");
    expect(codes).toContain("LH_CLS_BUDGET");
    expect(codes).toContain("LH_INP_BUDGET");
    expect(codes).toContain("LH_TTFB_BUDGET");
  });

  it("skips a metric whose budget is undefined", () => {
    const report = evaluateBudgets(extractMetrics(lhr("broken/lhr-bad.json")), { cls: 0.1 }, { strict: false });
    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes.has("LH_LCP_BUDGET")).toBe(false);
    expect(codes.has("LH_CLS_BUDGET")).toBe(true);
  });

  it("notices a budgeted metric that is missing from the report", () => {
    const report = evaluateBudgets(extractMetrics({ audits: {} }), { lcp: 2500 }, { strict: false });
    expect(report.findings.some((f) => f.code === "LH_METRIC_MISSING")).toBe(true);
  });
});

describe("lab-proxy labelling", () => {
  it("names TBT when it stood in for INP", () => {
    const m = extractMetrics({ audits: { "total-blocking-time": { numericValue: 900 } } });
    expect(m.sources.inp).toBe("total-blocking-time");
    const report = evaluateBudgets(m, { inp: 200 }, { strict: false });
    expect(report.findings[0].message).toContain("INP (lab proxy: TBT)");
  });

  it("uses the plain name for a real INP audit", () => {
    const m = extractMetrics({ audits: { "interaction-to-next-paint": { numericValue: 900 } } });
    const report = evaluateBudgets(m, { inp: 200 }, { strict: false });
    expect(report.findings[0].message).toMatch(/^INP 900ms/);
  });
});
