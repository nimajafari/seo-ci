# `validate-robots`

> SEO deploy gate — assert `robots.txt` allow/deny rules with a
> **wildcard-capable** parser, before a bad rule de-indexes your site.

## What it catches

- **The de-indexing catastrophe** — a staging `Disallow: /` under
  `User-agent: *` shipping to production. (`ROBOTS_CATCHALL_DISALLOW`)
- **A root block scoped to a specific agent** — `Disallow: /` under
  `User-agent: Googlebot`. (`ROBOTS_ROOT_BLOCKED`)
- **robots.txt answering 5xx or 429** — Google treats an erroring robots.txt
  as *disallow everything*, so a flaky origin de-indexes the site.
  (`ROBOTS_SERVER_ERROR`, URL mode)
- **robots.txt answering 404/other 4xx** — crawlers then treat the site as
  fully crawlable; the error page is never parsed as rules, and `blocked`
  assertions still run against the empty rule set. (`ROBOTS_NOT_FOUND`, warning)
- **A legacy rule that silently blocks a business-critical URL** — assert it
  stays crawlable via `allowed`. (`ROBOTS_ALLOWED_BLOCKED`)
- **A URL that should be blocked but isn't** via `blocked`.
  (`ROBOTS_BLOCKED_CRAWLABLE`)
- **Smells (warnings):** a UTF-8 BOM (`ROBOTS_BOM`), `Crawl-delay` aimed at
  Googlebot which Google ignores (`ROBOTS_CRAWL_DELAY`), and blocked CSS/JS
  that breaks rendering (`ROBOTS_BLOCKED_ASSETS`).

## Why a special parser (correctness note)

Python's `urllib.robotparser` does **not** implement Google's `*` and `$`
wildcards — it treats `Disallow: /*?*x=` as a literal prefix and silently
gets the answer wrong. This action uses the npm
[`robots-parser`](https://www.npmjs.com/package/robots-parser) package, which
implements the wildcard rules faithfully.

**Fidelity tradeoff:** `robots-parser` is a faithful JS reimplementation, not
Google's own C++ parser ([`google/robotstxt`](https://github.com/google/robotstxt)).
For the last few percent of edge-case fidelity, wrap the C++ parser in a
container. For CI gating, `robots-parser` is the right tradeoff: no native
build, correct wildcards.

## Usage

```yaml
- uses: nimajafari/seo-ci/actions/validate-robots@v1
  with:
    robots: https://www.example.com/robots.txt
    allowed: |
      https://www.example.com/products/flagship-widget
      https://www.example.com/blog/launch-post
    blocked: |
      https://www.example.com/admin/
      https://www.example.com/cart/
    user-agent: Googlebot
    strict: false
```

Against a build artifact instead of a live URL:

```yaml
- uses: nimajafari/seo-ci/actions/validate-robots@v1
  with:
    robots: ./public/robots.txt
    site-url: https://www.example.com   # resolves bare-path targets
    allowed: |
      /products/flagship-widget
```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `robots` | — (required) | `robots.txt` file path or URL. |
| `allowed` | `""` | URLs/paths that MUST be crawlable (newline or comma separated). |
| `blocked` | `""` | URLs/paths that MUST be blocked. |
| `user-agent` | `Googlebot` | Agent to evaluate rules as. |
| `strict` | `false` | Treat warnings as errors. |
| `allow-catchall-disallow` | `false` | Opt in to a legitimate site-wide `Disallow: /`. |
| `site-url` | `""` | Origin for resolving bare paths in file mode. |
| `report-path` | `""` | Write the JSON report to this path. |

## Outputs

| Output | Description |
| --- | --- |
| `passed` | `true` when the gate passed. |
| `errors` / `warnings` / `notices` | Finding counts by severity. |
| `report` | Full JSON report (`{ ok, strict, errors, warnings, notices, findings }`). |

## Exit behavior

Exits non-zero on any error-severity finding (or any warning in `strict`
mode). Findings are emitted as GitHub annotations and printed as grep-able
`SEVERITY [CODE] message :: target` lines.

> **Caveat:** This is a starting point, not a drop-in guarantee. Your
> indexable set and URL patterns are specific to your site — tune `allowed`
> / `blocked` to match. And never serve crawlers a different `robots.txt`
> than users; cloaking violates Google's policies.
