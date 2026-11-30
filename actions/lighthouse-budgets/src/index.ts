// lighthouse-budgets entrypoint. Two modes:
//   * report mode  — evaluate an existing LHR JSON (deterministic; used by CI).
//   * collect mode — spawn @lhci/cli to produce a fresh LHR, then evaluate it.
import * as core from "@actions/core";
import { readFileSync, writeFileSync } from "node:fs";
import { getString, getList, getBool, getNumber, getOptionalNumber, runAction, InputError } from "../../../src/lib/action";
import { extractMetrics, evaluateBudgets, type Budgets, type Lhr } from "./budgets";
import { collectLhr } from "./collect";

void runAction(async () => {
  const reportInput = getString("report");
  const urls = getList("urls");

  // Defaults live in action.yml; an explicitly-empty input disables that budget.
  const budgets: Budgets = {
    lcp: getOptionalNumber("lcp-budget"),
    inp: getOptionalNumber("inp-budget"),
    cls: getOptionalNumber("cls-budget"),
    ttfb: getOptionalNumber("ttfb-budget"),
  };

  const strict = getBool("strict", false);

  // Resolve the LHR path: explicit report wins, else collect from URLs.
  let lhrPath: string;
  if (reportInput) {
    lhrPath = reportInput;
  } else if (urls.length > 0) {
    lhrPath = collectLhr(urls, { runs: getNumber("runs", 1), outputDir: getString("output-dir", ".lighthouseci") });
  } else {
    throw new InputError("Provide either `report` (a Lighthouse JSON path) or `urls` to collect");
  }

  const raw = readFileSync(lhrPath, "utf8");
  const lhr = JSON.parse(raw) as Lhr;
  const label = lhr.finalUrl || lhr.requestedUrl || lhrPath;

  // Surface the evaluated report so a workflow can upload it as an artifact.
  const reportPath = getString("report-path");
  if (reportPath && reportPath !== lhrPath) writeFileSync(reportPath, raw);
  core.setOutput("lhr-path", reportPath || lhrPath);

  const metrics = extractMetrics(lhr);
  return evaluateBudgets(metrics, budgets, { strict, label });
});
