# Contributing to seo-ci

Thanks for helping keep SEO regressions out of production. Issues and PRs are
welcome.

## The bar

- **One sharp theme.** Every action is an SEO deploy gate — nothing else. If a
  change broadens the scope beyond "catch a technical-SEO regression before it
  ships," it probably belongs in a different tool.
- **A gate must be able to fail.** Every gate ships with a `good` fixture it
  passes and a `broken` fixture it fails, exercised by the negative integration
  job. No exceptions.
- **Self-contained.** No proprietary credentials to build, test, or demo.

## Local workflow

```bash
npm ci
npm run verify   # typecheck + lint + test + build
```

`npm run serve-fixtures` serves the fixtures at `http://127.0.0.1:8099` for
manual URL-mode testing.

## Project layout

- `src/lib/` — the shared, dependency-light library (report model, fetch, HTML,
  robots, XML, URL helpers, and the GitHub Actions wiring). Keep it pure and
  unit-tested; it is bundled into every action.
- `actions/<name>/` — one gate each: `action.yml`, `src/` (with the **pure check
  logic factored out** of `index.ts` so it is testable without the Actions
  runtime), tests, a focused `README.md`, and the committed `dist/index.js`.
- `fixtures/good` + `fixtures/broken` — the proof the gates work.

## Adding a new gate

1. Scaffold `actions/<name>/` mirroring an existing action (e.g.
   `validate-robots`). Entry point is `void runAction(async () => …)` — never
   top-level `await` (the CJS bundle forbids it).
2. Put the decision logic in a pure module and the I/O in `index.ts`.
3. Add a `good` and a `broken` fixture and wire both into
   `.github/workflows/test.yml` (positive + negative jobs).
4. Write unit tests (and URL-mode tests via `tests/helpers/fixture-server.mjs`).
5. `npm run build` and **commit the `dist/`** — CI fails if it drifts from
   source.
6. `npm run verify` must be green before you open the PR.

## Releasing

1. Make sure `main` is green and `npm run build` produces no diff.
2. Add the release to [CHANGELOG.md](CHANGELOG.md).
3. Tag and push: `git tag -a v1.2.0 -m "v1.2.0" && git push origin v1.2.0`.

[`.github/workflows/release.yml`](.github/workflows/release.yml) re-runs
`npm run verify`, refuses a tag whose `dist/` is stale, publishes the GitHub
release, and force-moves the major tag (`v1`) to it. A breaking change to any
action's inputs, outputs, or finding codes needs a new major (`v2`).

## Coding notes

- TypeScript strict; ESM source, CJS bundles targeting Node 24 (`runs.using: node24`).
- Numeric inputs go through `getNumber` / `getOptionalNumber`, which throw on a
  malformed value. A typo must never fall back to a default or switch a check off.
- Findings use stable, grep-able UPPER_SNAKE codes prefixed by the gate
  (`ROBOTS_*`, `SITEMAP_*`, `CANONICAL_*`, `REDIRECT_*`, `JSONLD_*`, `LH_*`,
  `SMOKE_*`).
- Severity: `error` fails the gate; `warning` fails only in `strict` mode;
  `notice` is informational.

By contributing you agree your work is licensed under the repository's
[MIT license](LICENSE).
