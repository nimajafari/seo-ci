// Pure Core Web Vitals budget logic — no Chrome, no lhci. Given a parsed
// Lighthouse Result (LHR) JSON, pull the metrics and compare them to budgets.
// This is the deterministic, unit-tested core; collection lives in ./collect.ts.
import { Report } from "../../../src/lib/report";

export interface Lhr {
  audits?: Record<string, { numericValue?: number } | undefined>;
  finalUrl?: string;
  requestedUrl?: string;
}

export interface Metrics {
  lcp?: number; // ms
  cls?: number; // unitless
  inp?: number; // ms
  ttfb?: number; // ms
  /** Metric keys whose audit (and all fallbacks) was absent from the LHR. */
  missing: string[];
  /** The audit id each present metric was read from (reveals fallbacks). */
  sources: Partial<Record<keyof Budgets, string>>;
}

export interface Budgets {
  lcp?: number;
  cls?: number;
  inp?: number;
  ttfb?: number;
}

// Audit ids per metric, in preference order. Lab runs don't always carry a real
// INP, so it falls back to Total Blocking Time; TTFB falls back to its older id.
const AUDIT_IDS: Record<keyof Budgets, string[]> = {
  lcp: ["largest-contentful-paint"],
  cls: ["cumulative-layout-shift"],
  inp: ["interaction-to-next-paint", "experimental-interaction-to-next-paint", "total-blocking-time"],
  ttfb: ["server-response-time", "time-to-first-byte"],
};

function readAudit(lhr: Lhr, ids: string[]): { value: number; id: string } | undefined {
  for (const id of ids) {
    const v = lhr.audits?.[id]?.numericValue;
    if (typeof v === "number") return { value: v, id };
  }
  return undefined;
}

export function extractMetrics(lhr: Lhr): Metrics {
  const metrics: Metrics = { missing: [], sources: {} };
  for (const key of Object.keys(AUDIT_IDS) as (keyof Budgets)[]) {
    const found = readAudit(lhr, AUDIT_IDS[key]);
    if (found === undefined) {
      metrics.missing.push(key);
    } else {
      metrics[key] = found.value;
      metrics.sources[key] = found.id;
    }
  }
  return metrics;
}

/** Display name for a metric, naming the lab proxy when a fallback was used. */
function metricLabel(key: keyof Budgets, metrics: Metrics): string {
  if (key === "inp" && metrics.sources.inp === "total-blocking-time") return "INP (lab proxy: TBT)";
  return key.toUpperCase();
}

const UNIT: Record<keyof Budgets, string> = { lcp: "ms", cls: "", inp: "ms", ttfb: "ms" };
const CODE: Record<keyof Budgets, string> = {
  lcp: "LH_LCP_BUDGET",
  cls: "LH_CLS_BUDGET",
  inp: "LH_INP_BUDGET",
  ttfb: "LH_TTFB_BUDGET",
};

function fmt(key: keyof Budgets, n: number): string {
  return key === "cls" ? String(n) : `${Math.round(n)}${UNIT[key]}`;
}

export function evaluateBudgets(
  metrics: Metrics,
  budgets: Budgets,
  opts: { strict: boolean; label?: string },
): Report {
  const report = new Report({ name: "lighthouse-budgets", strict: opts.strict });
  const target = opts.label;

  for (const key of Object.keys(budgets) as (keyof Budgets)[]) {
    const budget = budgets[key];
    if (budget === undefined) continue; // budget not set → skip this metric

    if (metrics.missing.includes(key)) {
      report.notice(
        "LH_METRIC_MISSING",
        `${key.toUpperCase()} has a budget but no audit was found in the Lighthouse report`,
        target,
      );
      continue;
    }
    const value = metrics[key];
    if (value === undefined) continue;
    if (value > budget) {
      report.error(
        CODE[key],
        `${metricLabel(key, metrics)} ${fmt(key, value)} exceeds budget ${fmt(key, budget)}`,
        target,
        { metric: key, value, budget, audit: metrics.sources[key] },
      );
    }
  }

  return report;
}
