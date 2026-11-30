// The single bridge between the pure check logic and the GitHub Actions
// runtime. Every action's `index.ts` reads inputs through these helpers and
// hands the resulting Report to `finishAction`, which emits annotations, sets
// outputs, writes the optional JSON artifact, and fails the step on errors.
import * as core from "@actions/core";
import { writeFileSync } from "node:fs";
import type { Finding, Report } from "./report";

/**
 * A misconfigured input. Reported as a one-line message, without a stack
 * trace: the fix is in the caller's workflow file, not in this code.
 */
export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

/** Split a multiline / comma / whitespace separated input into clean tokens. */
export function splitList(value: string): string[] {
  return value
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function getString(name: string, fallback = ""): string {
  const v = core.getInput(name);
  return v === "" ? fallback : v;
}

export function getBool(name: string, fallback = false): boolean {
  const raw = core.getInput(name).trim().toLowerCase();
  if (raw === "") return fallback;
  return raw === "true" || raw === "1" || raw === "yes";
}

/**
 * A numeric input. Empty means `fallback`; anything else that isn't a finite
 * number throws — a typo must not silently fall back to a default (or, for a
 * budget, switch the check off).
 */
export function getNumber(name: string, fallback: number): number {
  return getOptionalNumber(name) ?? fallback;
}

/** A numeric input that is `undefined` when empty, and throws when malformed. */
export function getOptionalNumber(name: string): number | undefined {
  const raw = core.getInput(name).trim();
  if (raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new InputError(`Input \`${name}\` must be a number, got "${raw}"`);
  }
  return n;
}

export function getList(name: string): string[] {
  return splitList(core.getInput(name));
}

/** Parse an input that may be raw JSON; returns undefined when empty. */
export function getJson<T>(name: string): T | undefined {
  const raw = core.getInput(name).trim();
  if (!raw) return undefined;
  return JSON.parse(raw) as T;
}

export interface Pair {
  left: string;
  right?: string;
}

/**
 * Parse a list of pairs. Accepts either a JSON array (of objects keyed by
 * `leftKey`/`rightKey`, or two-element arrays) or one pair per line using any
 * of the separators `->`, `=>`, `|`, or whitespace.
 */
export function parsePairs(raw: string, leftKey: string, rightKey: string): Pair[] {
  const text = raw.trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    const arr = JSON.parse(text) as unknown[];
    return arr.map((item) => {
      if (Array.isArray(item)) return { left: String(item[0]), right: item[1] != null ? String(item[1]) : undefined };
      const obj = item as Record<string, unknown>;
      const left = obj[leftKey] ?? obj.url ?? obj.from;
      const right = obj[rightKey] ?? obj.expected ?? obj.to;
      return { left: String(left), right: right != null ? String(right) : undefined };
    });
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => {
      const m = line.split(/\s*(?:->|=>|\||\t|,)\s*|\s+/);
      const parts = m.filter((p) => p.length > 0);
      return { left: parts[0], right: parts[1] };
    });
}

function annotate(finding: Finding): void {
  const props: core.AnnotationProperties = { title: finding.code };
  const msg = finding.target ? `${finding.message} (${finding.target})` : finding.message;
  if (finding.severity === "error") core.error(msg, props);
  else if (finding.severity === "warning") core.warning(msg, props);
  else core.notice(msg, props);
}

function writeJobSummary(report: Report): void {
  // Job summaries only exist on a runner; off-runner this env var is unset and
  // core.summary.write() would reject asynchronously.
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  try {
    const { errors, warnings, notices } = report.counts();
    const rows = report.findings.map((f) => [
      f.severity.toUpperCase(),
      `\`${f.code}\``,
      f.message,
      f.target ? `\`${f.target}\`` : "",
    ]);
    let s = core.summary
      .addHeading(`${report.name} — ${report.ok ? "✅ passed" : "❌ failed"}`, 3)
      .addRaw(`errors: ${errors} · warnings: ${warnings} · notices: ${notices}`)
      .addBreak();
    if (rows.length) {
      s = s.addTable([
        [
          { data: "Severity", header: true },
          { data: "Code", header: true },
          { data: "Message", header: true },
          { data: "Target", header: true },
        ],
        ...rows,
      ]);
    }
    void s.write().catch(() => {});
  } catch {
    /* not on a runner — ignore */
  }
}

/** Emit annotations + outputs for a finished report and fail the step if needed. */
export function finishAction(report: Report, extraOutputs: Record<string, string> = {}): void {
  for (const f of report.findings) annotate(f);

  const text = report.toText();
  core.info(text);

  const json = report.toJson();
  const { errors, warnings, notices } = report.counts();
  core.setOutput("passed", String(report.ok));
  core.setOutput("errors", String(errors));
  core.setOutput("warnings", String(warnings));
  core.setOutput("notices", String(notices));
  core.setOutput("report", json);
  for (const [k, v] of Object.entries(extraOutputs)) core.setOutput(k, v);

  const reportPath = core.getInput("report-path").trim();
  if (reportPath) {
    try {
      writeFileSync(reportPath, json);
      core.info(`Wrote JSON report to ${reportPath}`);
    } catch (err) {
      core.warning(`Could not write report to ${reportPath}: ${String(err)}`);
    }
  }

  writeJobSummary(report);

  if (!report.ok) {
    const why = report.strict
      ? `${errors} error(s), ${warnings} warning(s) [strict]`
      : `${errors} error(s)`;
    core.setFailed(`${report.name}: gate failed — ${why}`);
  } else {
    core.info(`${report.name}: gate passed (${warnings} warning(s), ${notices} notice(s))`);
  }
}

/** Standard entrypoint wrapper: runs `fn`, finishing or failing cleanly. */
export async function runAction(fn: () => Promise<Report> | Report): Promise<void> {
  try {
    const report = await fn();
    finishAction(report);
  } catch (err) {
    if (err instanceof InputError) core.setFailed(err.message);
    else core.setFailed(err instanceof Error ? err.stack || err.message : String(err));
  }
}
