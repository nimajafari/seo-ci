// HTTP-header SEO signals shared by every gate that inspects a live response:
// the `X-Robots-Tag` indexing directives and the `Link: rel=canonical` header.
// Keeping one parser for each means the gates can't disagree about what a
// response says.

/**
 * Directive names that take a `name: value` form. A leading `token:` that is
 * NOT one of these is a user-agent scope (e.g. `googlebot: noindex`).
 */
const VALUED_DIRECTIVES = new Set([
  "max-snippet",
  "max-image-preview",
  "max-video-preview",
  "unavailable_after",
]);

export interface XRobotsDirectives {
  /** Directive tokens that apply to the agent, lowercased. */
  directives: string[];
  noindex: boolean;
  nofollow: boolean;
}

/**
 * Parse an `X-Robots-Tag` header the way Google does: comma-separated
 * directives, optionally scoped to a crawler with a `<agent>:` prefix that
 * stays in effect until the next prefix. Only unscoped directives and those
 * scoped to `userAgent` apply. Valued directives such as
 * `max-image-preview:none` are not mistaken for `none`.
 *
 * Note: Node's `Headers#get` joins repeated headers with ", ", so an unscoped
 * directive in a second header that follows a scoped one is attributed to that
 * scope. That errs towards *not* flagging, which is the safe direction for a
 * gate that fails builds.
 */
export function parseXRobotsTag(header: string | null, userAgent = "googlebot"): XRobotsDirectives {
  const directives: string[] = [];
  if (header) {
    const ua = userAgent.toLowerCase();
    let scope: string | null = null;
    for (const raw of header.split(",")) {
      let token = raw.trim().toLowerCase();
      if (!token) continue;
      const m = token.match(/^([a-z0-9_.-]+)\s*:\s*(.*)$/);
      if (m && !VALUED_DIRECTIVES.has(m[1])) {
        scope = m[1];
        token = m[2].trim();
        if (!token) continue;
      }
      if (scope === null || scope === ua || ua.includes(scope)) directives.push(token);
    }
  }
  return {
    directives,
    noindex: directives.includes("noindex") || directives.includes("none"),
    nofollow: directives.includes("nofollow") || directives.includes("none"),
  };
}

/** The canonical URL from an HTTP `Link:` header, resolved against `baseUrl`. */
export function parseLinkCanonical(linkHeader: string | null, baseUrl: string): string | null {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(/,(?=\s*<)/)) {
    const m = part.match(/<([^>]+)>(.*)$/);
    if (!m) continue;
    const rel = m[2].match(/;\s*rel\s*=\s*(?:"([^"]*)"|([^;\s]+))/i);
    const rels = (rel?.[1] ?? rel?.[2] ?? "").toLowerCase().split(/\s+/);
    if (!rels.includes("canonical")) continue;
    try {
      return new URL(m[1].trim(), baseUrl).toString();
    } catch {
      return m[1].trim();
    }
  }
  return null;
}
