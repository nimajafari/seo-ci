// Pure canonical-evaluation logic — no network, no @actions/core. Given what
// was found on a page (HTML canonical, HTTP Link canonical, how many canonical
// links, the fetch status), decide which findings apply.
import { Report } from "../../../src/lib/report";
import { urlsEquivalent, type CanonicalForm } from "../../../src/lib/url";

export interface CanonicalInput {
  url: string;
  /** The canonical this URL is expected to declare (default: itself). */
  expected: string;
  htmlCanonical: string | null;
  headerCanonical: string | null;
  canonicalCount: number;
}

export { parseLinkCanonical } from "../../../src/lib/headers";

/** Add canonical findings for one page to `report`. */
export function evaluateCanonical(report: Report, input: CanonicalInput, form: CanonicalForm): void {
  const { url, expected, htmlCanonical, headerCanonical, canonicalCount } = input;

  if (canonicalCount > 1) {
    report.error("CANONICAL_MULTIPLE", `Page declares ${canonicalCount} rel="canonical" links; there must be exactly one`, url);
  }

  if (htmlCanonical && headerCanonical && !urlsEquivalent(htmlCanonical, headerCanonical, form)) {
    report.error(
      "CANONICAL_CONFLICT",
      `HTML canonical (${htmlCanonical}) disagrees with the HTTP Link header canonical (${headerCanonical})`,
      url,
      { htmlCanonical, headerCanonical },
    );
  }

  const effective = htmlCanonical ?? headerCanonical;
  if (!effective) {
    report.error("CANONICAL_MISSING", "Page declares no canonical (neither <link rel=canonical> nor Link header)", url);
    return;
  }

  if (!urlsEquivalent(effective, expected, form)) {
    report.error(
      "CANONICAL_MISMATCH",
      `Canonical points at ${effective}, expected ${expected}`,
      url,
      { effective, expected },
    );
  }
}
