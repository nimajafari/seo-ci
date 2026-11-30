// HTTP and resource-loading helpers shared by the gates. Built on Node's global
// fetch (Node 24 on the Actions runner). Redirect-following is always explicit: callers that walk
// chains use `fetchManual` so a multi-hop redirect can never be hidden.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

/** Identifies seo-ci to origins; many of the gates evaluate as Googlebot. */
export const DEFAULT_USER_AGENT =
  "seo-ci/1.0 (+https://github.com/nimajafari/seo-ci)";

export interface FetchOptions {
  userAgent?: string;
  timeoutMs?: number;
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
}

export interface FetchResult {
  url: string;
  status: number;
  ok: boolean;
  headers: Headers;
  body: string;
  /** Raw bytes, decompressed if the payload was gzip. */
  bytes: Uint8Array;
}

const DEFAULT_TIMEOUT = 15000;

function looksGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/** Fetch following redirects normally; gunzips gzip payloads transparently. */
export async function fetchResource(url: string, opts: FetchOptions = {}): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT);
  try {
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": opts.userAgent ?? DEFAULT_USER_AGENT,
        ...opts.headers,
      },
    });
    const raw = new Uint8Array(await res.arrayBuffer());
    const encoding = (res.headers.get("content-encoding") || "").toLowerCase();
    // fetch auto-decompresses Content-Encoding: gzip; only gunzip when the
    // server hands us raw gzip bytes (e.g. a .xml.gz served as application/gzip).
    const bytes = encoding.includes("gzip") || !looksGzip(raw) ? raw : gunzipSync(raw);
    return {
      url: res.url || url,
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      body: Buffer.from(bytes).toString("utf8"),
      bytes,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ManualRedirectResult {
  url: string;
  status: number;
  location: string | null;
  headers: Headers;
}

/** Fetch a single URL WITHOUT following redirects — the basis of chain walking. */
export async function fetchManual(url: string, opts: FetchOptions = {}): Promise<ManualRedirectResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT);
  try {
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": opts.userAgent ?? DEFAULT_USER_AGENT,
        ...opts.headers,
      },
    });
    const loc = res.headers.get("location");
    // The body is never read here; cancel it so undici can release the socket.
    await res.body?.cancel().catch(() => {});
    return {
      url,
      status: res.status,
      location: loc ? new URL(loc, url).toString() : null,
      headers: res.headers,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function isUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/**
 * Load a resource that may be either a local file path or an http(s) URL.
 * Returns the decoded text plus, for URLs, the response metadata.
 */
export async function loadResource(
  pathOrUrl: string,
  opts: FetchOptions = {},
): Promise<{ body: string; bytes: Uint8Array; fromUrl: boolean; result?: FetchResult }> {
  if (isUrl(pathOrUrl)) {
    const result = await fetchResource(pathOrUrl, opts);
    return { body: result.body, bytes: result.bytes, fromUrl: true, result };
  }
  const buf = await readFile(pathOrUrl);
  let bytes = new Uint8Array(buf);
  if (looksGzip(bytes)) bytes = gunzipSync(bytes);
  return { body: Buffer.from(bytes).toString("utf8"), bytes, fromUrl: false };
}
