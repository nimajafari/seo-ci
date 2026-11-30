// Pure redirect-chain evaluation — no network. Given an already-walked chain of
// hops, decide whether it is a clean single hop to a 200 (or fewer), or one of
// the failure modes: too many hops, a loop, a non-200 terminus, or the wrong
// final URL.
import { Report } from "../../../src/lib/report";
import { urlsEquivalent, type CanonicalForm } from "../../../src/lib/url";

export interface RedirectHop {
  url: string;
  /** HTTP status; 0 when the request itself failed (see `error`). */
  status: number;
  location: string | null;
  /** Network-level failure (DNS, TLS, timeout) for this hop. */
  error?: string;
}

export interface ChainEvalOptions {
  maxHops: number;
  expectedTo?: string;
  form?: CanonicalForm;
}

/** Render a chain as `a (301) -> b (302) -> c (200)`. */
export function renderChain(chain: RedirectHop[]): string {
  return chain.map((h) => `${h.url} (${h.error ? "fetch failed" : h.status})`).join(" -> ");
}

function isRedirect(status: number): boolean {
  return status >= 300 && status < 400;
}

export function evaluateChain(report: Report, from: string, chain: RedirectHop[], opts: ChainEvalOptions): void {
  const form = opts.form ?? "any";
  const rendered = renderChain(chain);

  if (chain.length === 0) {
    report.error("REDIRECT_NO_RESPONSE", "No response while walking redirects", from);
    return;
  }

  // Loop: a URL appears more than once in the chain.
  const seen = new Set<string>();
  for (const hop of chain) {
    if (seen.has(hop.url)) {
      report.error("REDIRECT_LOOP", `Redirect loop detected: ${rendered}`, from, { chain });
      return;
    }
    seen.add(hop.url);
  }

  const hops = chain.filter((h) => isRedirect(h.status)).length;
  const terminus = chain[chain.length - 1];

  if (hops > opts.maxHops) {
    report.error(
      "REDIRECT_TOO_MANY_HOPS",
      `${hops} redirect hops (max ${opts.maxHops}): ${rendered}`,
      from,
      { hops, chain },
    );
  }

  if (terminus.error) {
    report.error("REDIRECT_FETCH_FAILED", `Request failed (${terminus.error}): ${rendered}`, from, { chain });
    return;
  }

  if (terminus.status !== 200) {
    report.error(
      "REDIRECT_BAD_TERMINUS",
      `Chain ends at HTTP ${terminus.status}, not 200: ${rendered}`,
      from,
      { chain },
    );
    return;
  }

  if (opts.expectedTo && !urlsEquivalent(terminus.url, opts.expectedTo, form)) {
    report.error(
      "REDIRECT_WRONG_TARGET",
      `Chain ends at ${terminus.url}, expected ${opts.expectedTo}: ${rendered}`,
      from,
      { chain },
    );
  }
}
