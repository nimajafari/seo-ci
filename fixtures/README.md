# Fixtures

Self-contained test artifacts so every gate can be exercised with **zero
setup** — no credentials, no network. There are two parallel trees:

- **`good/`** — clean artifacts. Every gate must **pass** against these.
- **`broken/`** — the same kinds of artifacts with one or more deliberately
  planted defects. Every gate must **fail** against these (a gate that can't
  fail is theater).

The integration jobs in [`.github/workflows/test.yml`](../.github/workflows/test.yml)
run each action against both trees and assert the outcome.

## Serving fixtures over HTTP

URL-mode gates need a server. A tiny, dependency-free one lives at
[`tests/helpers/fixture-server.mjs`](../tests/helpers/fixture-server.mjs):

```bash
npm run serve-fixtures   # http://127.0.0.1:8099/good/ and /broken/
```

Conventions it implements:

| Convention | Purpose |
| --- | --- |
| `GET /good/<path>` → `fixtures/good/<path>` | static file serving with correct `Content-Type` |
| `<file>.headers.json` sidecar | declare status code / response headers (redirects, `Link:` canonical, `X-Robots-Tag`) next to a fixture |
| `http://seo-ci.test` in any text body or header | rewritten to the live origin, so fixtures can use absolute URLs on an ephemeral port |
| `GET /<name>.gz` | gzips `<name>` on the fly, served as `application/gzip` (consumer must gunzip) |

## Traps in the good fixtures

Some `good/` fixtures carry signals a naive gate would misread, so the positive
job also proves there are no false positives:

| File | Looks suspicious, but is fine |
| --- | --- |
| `good/robots.txt` | `Disallow: /` scoped to one scraper, not `*` |
| `good/page-2.html` (sidecar) | `X-Robots-Tag: max-image-preview:none, bingbot: noindex` — no `noindex` for Googlebot |

## What each broken fixture plants

| File | Planted defect | Caught by |
| --- | --- | --- |
| `broken/robots.txt` | catch-all `Disallow: /` under `*`, blocked assets, Googlebot crawl-delay | validate-robots, post-deploy-smoke |
| `broken/sitemap.xml` | a 404, a `noindex` URL, a wrong-canonical URL, an invalid `<lastmod>`, a staging-host leak | audit-sitemap |
| `broken/sitemap-malformed.xml` | malformed XML | audit-sitemap (unit) |
| `broken/sitemap-xxe.xml` | XXE `DOCTYPE`/`ENTITY` payload | hardened XML parser (unit) |
| `broken/canonical-conflict.html` | HTML canonical ≠ HTTP `Link:` canonical | assert-canonicals |
| `broken/canonical-missing.html` | no canonical at all | assert-canonicals |
| `broken/hop-a` → `hop-b` → `hop-c` → `page-final.html` | a 3-hop redirect chain | check-redirect-chains |
| `broken/jsonld-invalid.html` | not valid JSON | validate-jsonld |
| `broken/jsonld-bad-shape.html` | valid JSON, invalid schema.org shape | validate-jsonld |
| `broken/jsonld-inconsistent.html` | markup describes data not on the page | validate-jsonld (consistency mode) |
| `broken/lhr-bad.json` | LCP/INP/CLS/TTFB over budget | lighthouse-budgets |
| `broken/outage/robots.txt` (sidecar only) | robots.txt answers HTTP 503 — Google treats the whole site as disallowed | validate-robots |
