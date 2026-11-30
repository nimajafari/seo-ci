// lhci collection wrapper. Spawns @lhci/cli as a subprocess (it is never
// imported — it needs Chrome and ships its own heavy tree, so it stays out of
// the bundle and is listed as an optionalDependency). Not unit-tested: it
// requires a real browser. The deterministic path is report mode (see index.ts).
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Pinned so a CI run never executes whatever `@lhci/cli` happens to be latest
 * on npm. Keep in step with the optionalDependency in package.json.
 */
export const LHCI_VERSION = "0.16.1";

export interface CollectOptions {
  runs: number;
  outputDir: string;
}

/**
 * Run `lhci collect` over the given URLs and return the path to one produced
 * Lighthouse Result JSON. Throws with actionable guidance on failure.
 */
export function collectLhr(urls: string[], opts: CollectOptions): string {
  if (urls.length === 0) throw new Error("No URLs provided to collect");

  const args = [
    "--yes",
    `@lhci/cli@${LHCI_VERSION}`,
    "collect",
    `--numberOfRuns=${opts.runs}`,
    ...urls.map((u) => `--url=${u}`),
  ];

  const result = spawnSync("npx", args, {
    stdio: "inherit",
    env: { ...process.env, LHCI_OUTPUT_DIR: opts.outputDir },
  });

  if (result.error) {
    throw new Error(
      `Failed to run @lhci/cli (${result.error.message}). Ensure Node and Chrome are available on the runner.`,
    );
  }
  if (result.status !== 0) {
    throw new Error(`@lhci/cli collect exited with code ${result.status}`);
  }

  const lhr = findLhrJson(opts.outputDir) ?? findLhrJson(".lighthouseci");
  if (!lhr) {
    throw new Error(`Could not find a Lighthouse report under ${opts.outputDir} or .lighthouseci`);
  }
  return lhr;
}

/** Find the newest lhr-*.json that lhci wrote. */
function findLhrJson(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const candidates = readdirSync(dir)
    .filter((f) => f.startsWith("lhr-") && f.endsWith(".json"))
    .map((f) => join(dir, f));
  if (candidates.length === 0) return null;
  // Prefer a file that actually parses as an LHR.
  for (const file of candidates.reverse()) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (parsed && parsed.audits) return file;
    } catch {
      /* skip */
    }
  }
  return candidates[0];
}
