#!/usr/bin/env node
// Serves the fixtures tree on a fixed port for manual exploration and for the
// CI integration jobs, which point each action at http://127.0.0.1:<port>/good
// (positive) and .../broken (negative).
import { createFixtureServer } from "../tests/helpers/fixture-server.mjs";

const port = Number(process.env.PORT || 8099);
const server = createFixtureServer();

server.listen(port, "127.0.0.1", () => {
  const base = `http://127.0.0.1:${port}`;
  console.log(`seo-ci fixtures served at ${base}`);
  console.log(`  good  : ${base}/good/`);
  console.log(`  broken: ${base}/broken/`);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
