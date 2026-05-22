// URL normalization helpers. The canonical-equivalence rules here are
// deliberately conservative: we only treat URLs as equal when the difference is
// something every search engine folds (scheme case, default ports, %-escaping,
// fragment). Trailing-slash and host (www) differences are intentionally
// preserved unless the caller opts into a specific canonical form.

export type CanonicalForm = "trailing_slash" | "no_trailing_slash" | "any";

/** Normalize for comparison: lowercase scheme/host, drop default port + fragment. */
export function normalizeUrl(input: string): string {
  const u = new URL(input);
  u.hash = "";
  if ((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443")) {
    u.port = "";
  }
  return u.toString();
}

/** True when two URLs are equal under `form`'s trailing-slash policy. */
export function urlsEquivalent(a: string, b: string, form: CanonicalForm = "any"): boolean {
  let ua: URL;
  let ub: URL;
  try {
    ua = new URL(normalizeUrl(a));
    ub = new URL(normalizeUrl(b));
  } catch {
    return a === b;
  }
  if (ua.protocol !== ub.protocol || ua.host !== ub.host) return false;
  if (ua.search !== ub.search) return false;
  const pa = stripIndex(ua.pathname);
  const pb = stripIndex(ub.pathname);
  if (form === "any") {
    return trimSlash(pa) === trimSlash(pb);
  }
  return pa === pb;
}

function stripIndex(pathname: string): string {
  return pathname.replace(/\/index\.html?$/i, "/");
}

function trimSlash(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

/** Does `pathname` satisfy the requested trailing-slash form? */
export function matchesCanonicalForm(urlStr: string, form: CanonicalForm): boolean {
  if (form === "any") return true;
  let pathname: string;
  try {
    pathname = new URL(urlStr).pathname;
  } catch {
    return false;
  }
  // The root path "/" is exempt — it has no meaningful trailing-slash variant.
  if (pathname === "/") return true;
  const hasSlash = pathname.endsWith("/");
  return form === "trailing_slash" ? hasSlash : !hasSlash;
}

const STAGING_HOST_PATTERNS = [
  /(^|\.)staging\./i,
  /(^|\.)stage\./i,
  /(^|\.)preview\./i,
  /(^|\.)preprod\./i,
  /(^|\.)dev\./i,
  /(^|\.)test\./i,
  /(^|\.)qa\./i,
  /\.local$/i,
  /\.internal$/i,
  /\.vercel\.app$/i,
  /\.netlify\.app$/i,
  /\.herokuapp\.com$/i,
  /\.pages\.dev$/i,
  /localhost/i,
];

/** Heuristic: does this host look like a non-production / staging environment? */
export function looksLikeStagingHost(host: string): boolean {
  return STAGING_HOST_PATTERNS.some((re) => re.test(host));
}

/** Extract the host (no port) from a URL, or null if it doesn't parse. */
export function hostOf(urlStr: string): string | null {
  try {
    return new URL(urlStr).hostname;
  } catch {
    return null;
  }
}
