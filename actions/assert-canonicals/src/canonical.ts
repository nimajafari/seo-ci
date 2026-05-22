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

/** Parse a canonical URL out of an HTTP `Link:` header, resolved against base. */
export function parseLinkCanonical(linkHeader: string | null, baseUrl: string): string | null {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(",")) {
    const m = part.match(/<([^>]+)>\s*;\s*rel\s*=\s*"?\s*canonical\s*"?/i);
    if (m) {
      try {
        return new URL(m[1].trim(), baseUrl).toString();
      } catch {
        return m[1].trim();
      }
    }
  }
  return null;
}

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
