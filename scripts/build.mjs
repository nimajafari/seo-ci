#!/usr/bin/env node
// Bundles each action's src/index.ts into a self-contained dist/index.js.
// Every dependency is inlined so each action runs in isolation without an
// `npm install` step on the consumer's runner.
import { build } from "esbuild";
import { readdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const actionsDir = join(root, "actions");

const actions = readdirSync(actionsDir).filter((name) => {
  const entry = join(actionsDir, name, "src", "index.ts");
  return statSync(join(actionsDir, name)).isDirectory() && existsSync(entry);
});

if (actions.length === 0) {
  console.error("No actions found to build under actions/*/src/index.ts");
  process.exit(1);
}

let failed = false;
for (const name of actions) {
  const entry = join(actionsDir, name, "src", "index.ts");
  const outfile = join(actionsDir, name, "dist", "index.js");
  try {
    await build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      platform: "node",
      target: "node20",
      format: "cjs",
      minify: false,
      sourcemap: false,
      legalComments: "none",
      logLevel: "warning",
      // @lhci/cli is spawned as a subprocess, never imported, so it must not
      // be pulled into the bundle.
      external: ["@lhci/cli"],
    });
    console.log(`✓ bundled ${name} -> actions/${name}/dist/index.js`);
  } catch (err) {
    failed = true;
    console.error(`✗ failed to bundle ${name}:`, err);
  }
}

process.exit(failed ? 1 : 0);
