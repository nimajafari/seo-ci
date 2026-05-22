// Network orchestration for assert-canonicals: fetch each URL, extract the two
// canonical sources, and hand them to the pure evaluator. Exported so both
// index.ts and the URL-mode tests use the exact same path.
import { Report } from "../../../src/lib/report";
import { fetchResource } from "../../../src/lib/http";
import { extractHtmlCanonical, countHtmlCanonicals } from "../../../src/lib/html";
import type { CanonicalForm } from "../../../src/lib/url";
import { evaluateCanonical, parseLinkCanonical } from "./canonical";
import type { Pair } from "../../../src/lib/action";

export interface CanonicalRunOptions {
  canonicalForm: CanonicalForm;
  userAgent: string;
  strict: boolean;
}

export async function checkCanonicals(pairs: Pair[], opts: CanonicalRunOptions): Promise<Report> {
  const report = new Report({ name: "assert-canonicals", strict: opts.strict });

  for (const pair of pairs) {
    const url = pair.left;
    const expected = pair.right ? safeResolve(pair.right, url) : url;

    let res;
    try {
      res = await fetchResource(url, { userAgent: opts.userAgent });
    } catch (err) {
      report.error("CANONICAL_FETCH", `Could not fetch URL: ${String(err)}`, url);
      continue;
    }
    if (res.status !== 200) {
      report.error("CANONICAL_FETCH", `URL returned HTTP ${res.status}`, url);
      continue;
    }

    const htmlCanonical = extractHtmlCanonical(res.body, res.url);
    const headerCanonical = parseLinkCanonical(res.headers.get("link"), res.url);
    const canonicalCount = countHtmlCanonicals(res.body);

    evaluateCanonical(report, { url, expected, htmlCanonical, headerCanonical, canonicalCount }, opts.canonicalForm);
  }

  return report;
}

function safeResolve(target: string, base: string): string {
  try {
    return new URL(target, base).toString();
  } catch {
    return target;
  }
}
