// Network walker: follow redirects MANUALLY (never auto-follow) so every hop is
// observable, and return the full chain including the terminal non-3xx response.
import { fetchManual } from "../../../src/lib/http";
import type { RedirectHop } from "./chain";

export interface WalkOptions {
  userAgent: string;
  /** Safety cap so a redirect loop can't spin forever. */
  maxRedirects?: number;
}

export async function walkChain(from: string, opts: WalkOptions): Promise<RedirectHop[]> {
  const maxRedirects = opts.maxRedirects ?? 10;
  const chain: RedirectHop[] = [];
  let current = from;

  for (let i = 0; i <= maxRedirects; i++) {
    let res;
    try {
      res = await fetchManual(current, { userAgent: opts.userAgent });
    } catch (err) {
      const cause = err instanceof Error ? ((err.cause as Error | undefined)?.message ?? err.message) : String(err);
      chain.push({ url: current, status: 0, location: null, error: cause });
      break;
    }
    chain.push({ url: current, status: res.status, location: res.location });

    const isRedirect = res.status >= 300 && res.status < 400 && res.location;
    if (!isRedirect) break;

    // Stop if we've already visited the next URL (loop) — the evaluator reports it.
    if (chain.some((h) => h.url === res.location)) {
      chain.push({ url: res.location as string, status: -1, location: null });
      break;
    }
    current = res.location as string;
  }

  return chain;
}
