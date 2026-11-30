# `check-redirect-chains`

> SEO deploy gate — walk redirects **manually** and assert each route reaches
> its destination in a single hop ending at `200`.

## What it catches

- **Multi-hop chains** — the classic `http://` → `https://` → `https://www`
  → trailing-slash, i.e. 3+ hops where there should be 1. Every extra hop
  dilutes link signals and wastes crawl budget. (`REDIRECT_TOO_MANY_HOPS`)
- **Broken terminus** — the chain ends at a 404/5xx instead of 200.
  (`REDIRECT_BAD_TERMINUS`)
- **Redirect loops** (`REDIRECT_LOOP`).
- **Wrong destination** — lands somewhere other than the expected `to`, which
  may be relative to `from`. (`REDIRECT_WRONG_TARGET`)
- **Network failure** mid-chain (DNS, TLS, refused, timeout) — reported with
  the partial chain; the remaining routes are still checked.
  (`REDIRECT_FETCH_FAILED`)

On failure the **full chain** is reported, e.g.
`http://x/p (301) -> https://x/p (301) -> https://www.x/p (301) -> https://www.x/p/ (200)`.

## Usage

```yaml
- uses: nimajafari/seo-ci/actions/check-redirect-chains@v1
  with:
    routes: |
      http://example.com/         -> https://www.example.com/
      https://example.com/blog    -> https://www.example.com/blog/
      https://www.example.com/old -> https://www.example.com/new
    max-hops: 1
```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `routes` | — (required) | `from -> to` per line (`to` optional; JSON array accepted). |
| `max-hops` | `1` | Maximum allowed redirect hops per route. |
| `user-agent` | `Googlebot` | User-agent used for fetching. |
| `strict` | `false` | Treat warnings as errors. |
| `report-path` | `""` | Write the JSON report to this path. |

## Outputs

`passed`, `errors`, `warnings`, `notices`, `report` — see the
[top-level README](../../README.md#per-action-reference).

> **Caveat:** A starting point, not a drop-in guarantee. Your canonical host
> and trailing-slash policy are specific to your site; set `routes` and
> `max-hops` to match the redirects you actually intend to serve.
