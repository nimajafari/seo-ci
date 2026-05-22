# `lighthouse-budgets`

> SEO/performance deploy gate — enforce **Core Web Vitals budgets** from a
> Lighthouse report and fail the deploy when a metric drifts past budget.

## What it catches

A regression in any budgeted metric:

| Metric | Default budget | Code | Lighthouse audit (with fallbacks) |
| --- | --- | --- | --- |
| LCP | 2500 ms | `LH_LCP_BUDGET` | `largest-contentful-paint` |
| INP | 200 ms | `LH_INP_BUDGET` | `interaction-to-next-paint` → `total-blocking-time` |
| CLS | 0.1 | `LH_CLS_BUDGET` | `cumulative-layout-shift` |
| TTFB | 800 ms | `LH_TTFB_BUDGET` | `server-response-time` → `time-to-first-byte` |

A budgeted metric absent from the report is a notice (`LH_METRIC_MISSING`).
Set any budget input to an empty string to skip that metric.

## Two modes

**Report mode (deterministic — what CI uses).** Evaluate an LHR JSON you
already produced:

```yaml
- uses: nimajafari/seo-ci/actions/lighthouse-budgets@v1
  with:
    report: ./lhr.json
    lcp-budget: "2500"
    cls-budget: "0.1"
```

**Collection mode.** Let the action spawn `@lhci/cli` to produce a fresh report
(**requires Chrome on the runner**; `@lhci/cli` is spawned as a subprocess, not
bundled):

```yaml
- uses: nimajafari/seo-ci/actions/lighthouse-budgets@v1
  with:
    urls: |
      https://www.example.com/
      https://www.example.com/products/widget
    runs: "3"
    report-path: lhr.json
- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: lighthouse-report
    path: lhr.json
```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `report` | `""` | Existing LHR JSON path (skips collection). |
| `urls` | `""` | URLs to collect with lhci (collection mode). |
| `lcp-budget` / `inp-budget` / `cls-budget` / `ttfb-budget` | `2500` / `200` / `0.1` / `800` | Budgets; empty = skip. |
| `runs` | `1` | lhci runs per URL. |
| `output-dir` | `.lighthouseci` | Where lhci writes reports. |
| `strict` | `false` | Treat warnings as errors. |
| `report-path` | `""` | Copy the evaluated LHR here for artifact upload. |

## Outputs

`passed`, `errors`, `warnings`, `notices`, `report`, plus `lhr-path` (the report
that was evaluated). See the [top-level README](../../README.md#per-action-reference).

> **Caveat:** A starting point, not a drop-in guarantee. Budgets are
> site-specific — set them from your own field data. Lab Lighthouse metrics
> approximate field Core Web Vitals; in particular INP has no lab equivalent, so
> this gate falls back to Total Blocking Time as a proxy. Treat lab numbers as
> an early-warning signal, not ground truth.
