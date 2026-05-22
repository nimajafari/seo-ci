// A tiny, dependency-free HTTP server that serves the repo fixtures so the
// URL-mode of every action can be exercised end-to-end without the network.
//
// Conventions
// -----------
//  * Paths map straight onto the fixtures tree, e.g.
//      GET /good/robots.txt        -> fixtures/good/robots.txt
//      GET /broken/sitemap.xml     -> fixtures/broken/sitemap.xml
//  * A sibling `<file>.headers.json` lets a fixture declare HTTP-level
//    behaviour (status code, response headers, redirect Location, a synthetic
//    body) that cannot be expressed in the file body itself:
//      { "status": 301, "headers": { "Location": "http://seo-ci.test/good/x" } }
//    Sidecars may exist without a real body file (used for redirect hops).
//  * The literal host `http://seo-ci.test` is rewritten to the live origin in
//    every text body and header value, so fixtures can use absolute URLs while
//    the server still listens on an ephemeral port.
//  * `<name>.gz` is gzipped on the fly from `<name>` and served as
//    `application/gzip` (no Content-Encoding) so the consumer must gunzip it.
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesRoot = join(__dirname, "..", "..", "fixtures");

const PLACEHOLDER_HOST = "http://seo-ci.test";

const CONTENT_TYPES = {
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function isTextType(contentType) {
  return /text\/|xml|json|javascript/.test(contentType);
}

function safeJoin(relPath) {
  // Prevent path traversal outside the fixtures tree.
  const cleaned = normalize(relPath).replace(/^(\.\.[/\\])+/, "");
  const full = join(fixturesRoot, cleaned);
  if (!full.startsWith(fixturesRoot)) return null;
  return full;
}

function substitute(text, origin) {
  return text.split(PLACEHOLDER_HOST).join(origin);
}

export function createFixtureServer() {
  return createServer((req, res) => {
    const origin = `http://${req.headers.host}`;
    const url = new URL(req.url, origin);
    let relPath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (relPath === "" || relPath.endsWith("/")) relPath += "index.html";

    const isGzip = relPath.endsWith(".gz");
    const sourceRel = isGzip ? relPath.slice(0, -3) : relPath;

    const fullPath = safeJoin(sourceRel);
    const sidecarPath = fullPath ? `${fullPath}.headers.json` : null;

    let status = 200;
    let headers = {};
    let bodyBuf = null;

    // Apply a sidecar descriptor if present.
    if (sidecarPath && existsSync(sidecarPath)) {
      try {
        const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8"));
        if (typeof sidecar.status === "number") status = sidecar.status;
        if (sidecar.headers && typeof sidecar.headers === "object") {
          for (const [k, v] of Object.entries(sidecar.headers)) {
            headers[k] = substitute(String(v), origin);
          }
        }
        if (typeof sidecar.body === "string") {
          bodyBuf = Buffer.from(substitute(sidecar.body, origin), "utf8");
        }
      } catch {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Invalid sidecar JSON");
        return;
      }
    }

    // Resolve the body from disk when the sidecar did not supply one.
    if (bodyBuf === null) {
      if (fullPath && existsSync(fullPath)) {
        const ext = extname(sourceRel);
        const contentType = CONTENT_TYPES[ext] || "application/octet-stream";
        let raw = readFileSync(fullPath);
        if (isTextType(contentType)) {
          raw = Buffer.from(substitute(raw.toString("utf8"), origin), "utf8");
        }
        if (!headers["Content-Type"] && !headers["content-type"]) {
          headers["Content-Type"] = contentType;
        }
        bodyBuf = raw;
      } else if (sidecarPath && existsSync(sidecarPath)) {
        // Sidecar-only route (e.g. a redirect hop): empty body is fine.
        bodyBuf = Buffer.alloc(0);
      } else {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(`Not found: /${relPath}`);
        return;
      }
    }

    if (isGzip) {
      bodyBuf = gzipSync(bodyBuf);
      headers["Content-Type"] = "application/gzip";
    }

    res.writeHead(status, headers);
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(bodyBuf);
    }
  });
}

/**
 * Start the fixture server on an ephemeral port.
 * @returns {Promise<{ origin: string, port: number, close: () => Promise<void> }>}
 */
export function startFixtureServer() {
  const server = createFixtureServer();
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        origin: `http://127.0.0.1:${port}`,
        port,
        close: () =>
          new Promise((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}
