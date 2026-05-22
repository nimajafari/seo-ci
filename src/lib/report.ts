// A single, shared finding model used by every gate. Keeping it dependency-free
// (no @actions/core import here) means the check logic is trivially unit-testable
// without a GitHub Actions runtime — the action wiring lives in ./action.ts.

export type Severity = "error" | "warning" | "notice";

export interface Finding {
  severity: Severity;
  /** Stable, grep-able machine code, e.g. ROBOTS_CATCHALL_DISALLOW. */
  code: string;
  message: string;
  /** The URL or file path the finding pertains to. */
  target?: string;
  /** Arbitrary structured context for the JSON output. */
  detail?: Record<string, unknown>;
}

export interface ReportSummary {
  ok: boolean;
  strict: boolean;
  errors: number;
  warnings: number;
  notices: number;
  findings: Finding[];
}

export interface ReportOptions {
  /** When true, warnings are treated as failures. */
  strict?: boolean;
  /** Label used in headers/summaries, e.g. "validate-robots". */
  name?: string;
}

export class Report {
  readonly findings: Finding[] = [];
  readonly strict: boolean;
  readonly name: string;

  constructor(opts: ReportOptions = {}) {
    this.strict = opts.strict ?? false;
    this.name = opts.name ?? "seo-ci";
  }

  add(finding: Finding): this {
    this.findings.push(finding);
    return this;
  }

  error(code: string, message: string, target?: string, detail?: Record<string, unknown>): this {
    return this.add({ severity: "error", code, message, target, detail });
  }

  warn(code: string, message: string, target?: string, detail?: Record<string, unknown>): this {
    return this.add({ severity: "warning", code, message, target, detail });
  }

  notice(code: string, message: string, target?: string, detail?: Record<string, unknown>): this {
    return this.add({ severity: "notice", code, message, target, detail });
  }

  /** Fold another report's findings into this one (used for per-URL sub-reports). */
  merge(other: Report): this {
    for (const f of other.findings) this.findings.push(f);
    return this;
  }

  counts(): { errors: number; warnings: number; notices: number } {
    let errors = 0;
    let warnings = 0;
    let notices = 0;
    for (const f of this.findings) {
      if (f.severity === "error") errors++;
      else if (f.severity === "warning") warnings++;
      else notices++;
    }
    return { errors, warnings, notices };
  }

  /** A gate passes when it has no errors — and, in strict mode, no warnings. */
  get ok(): boolean {
    const { errors, warnings } = this.counts();
    if (errors > 0) return false;
    if (this.strict && warnings > 0) return false;
    return true;
  }

  summary(): ReportSummary {
    const { errors, warnings, notices } = this.counts();
    return { ok: this.ok, strict: this.strict, errors, warnings, notices, findings: this.findings };
  }

  /** Grep-able, one-finding-per-line plain text. */
  toText(): string {
    if (this.findings.length === 0) return `${this.name}: no findings`;
    return this.findings
      .map((f) => {
        const sev = f.severity.toUpperCase().padEnd(7);
        const tail = f.target ? ` :: ${f.target}` : "";
        return `${sev} [${f.code}] ${f.message}${tail}`;
      })
      .join("\n");
  }

  toJson(): string {
    return JSON.stringify(this.summary(), null, 2);
  }
}
