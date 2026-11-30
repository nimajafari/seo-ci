# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[semantic versioning](https://semver.org/): `@v1` always points at the latest
`v1.x.y` release.

## [Unreleased]

## [1.0.0] - 2026-11-29

### Fixed

- **audit-sitemap (file mode):** every URL in a local sitemap was reported as
  `SITEMAP_FOREIGN_HOST`, and robots rules were never applied, because the
  expected host was a placeholder (`example.com`). The host now comes from the
  new `site-url` input, or is inferred from the first `<loc>`
  (`SITEMAP_HOST_INFERRED`).
- **audit-sitemap:** with `max-redirect-hops > 0`, a redirected URL was
  compared against its own `<loc>` and failed `SITEMAP_CANONICAL_MISMATCH`; the
  canonical is now compared against the redirect destination.
- **audit-sitemap, post-deploy-smoke:** `X-Robots-Tag` parsing flagged
  `max-image-preview:none` and other agents' directives (`bingbot: noindex`)
  as `noindex`. Both gates now share a parser that follows Google's scoping
  rules.
- **audit-sitemap:** impossible `<lastmod>` dates such as `2026-02-30` were
  accepted. A time without a timezone is now a warning,
  `SITEMAP_LASTMOD_NO_TIMEZONE`, instead of passing silently.
- **validate-robots:** a robots.txt answering 5xx or 429 passed as "allow-all",
  and the HTML error page was parsed as rules. Google treats such a response as
  disallowing the whole site, so it now fails (`ROBOTS_SERVER_ERROR`). Other 4xx
  responses warn (`ROBOTS_NOT_FOUND`) and are evaluated as an empty file.
- **validate-jsonld:** a URL returning 404 passed with a "no JSON-LD" notice,
  and one unreachable URL aborted the run. Both are now `JSONLD_FETCH` errors,
  and the other sources are still validated.
- **check-redirect-chains:** a network failure on one route threw and
  discarded every other route's results. It is now `REDIRECT_FETCH_FAILED`,
  reported with the partial chain. A relative `to` is resolved against `from`.
- **lighthouse-budgets:** a non-numeric budget (e.g. `2.5s`) silently disabled
  that budget; it now fails the step. When TBT stands in for INP, the finding
  says `INP (lab proxy: TBT)`.
- **All actions:** a malformed numeric input now fails instead of falling back
  to the default.
- **Reusable workflow:** the pre-deploy job never checked out the calling
  repository, so file-path inputs such as `./public/robots.txt` could not be
  found. It now checks out the caller (`checkout`) and can download a build
  artifact (`build-artifact`, `build-artifact-path`).
- HTML canonical detection now matches `rel` case-insensitively and as a token
  list, as browsers do. `post-deploy-smoke` falls back to the `Link:` header
  canonical.

### Changed

- Actions run on **Node 24** (`runs.using: node24`); Node 20 is deprecated on
  GitHub-hosted runners.
- `fast-xml-parser` 4 → 5, `@actions/core` 1 → 3 (current `http-client` and
  `undici`), and patched `ajv` → `fast-uri`. These clear every advisory in the
  shipped bundles. Dev tooling: vitest 5, esbuild 0.28,
  `@lhci/cli` 0.16. `npm audit` is clean.
- Collection mode pins `@lhci/cli` instead of running whatever is latest on npm.
- `validate-jsonld` gains a `user-agent` input. The reusable workflow passes
  `user-agent`, `site-url`, and `robots` through to the relevant gates.
- GitHub Actions used by the workflows were updated to their current majors.

### Added

- Release workflow: publishes a GitHub release on a `vX.Y.Z` tag and moves the
  major tag, which `@v1` references depend on.
- Dependabot for npm and GitHub Actions.
- Negative integration case for a robots.txt that answers 503, and a
  false-positive trap in the good fixtures (`max-image-preview:none`,
  `bingbot: noindex`).

[Unreleased]: https://github.com/nimajafari/seo-ci/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/nimajafari/seo-ci/releases/tag/v1.0.0
