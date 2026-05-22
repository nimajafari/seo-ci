// check-redirect-chains entrypoint.
import { getString, getNumber, getBool, parsePairs, runAction } from "../../../src/lib/action";
import { Report } from "../../../src/lib/report";
import { walkChain } from "./walk";
import { evaluateChain } from "./chain";

void runAction(async () => {
  const routes = parsePairs(getString("routes"), "from", "to");
  if (routes.length === 0) throw new Error("Input `routes` is required (one `from -> to` per line)");

  const maxHops = getNumber("max-hops", 1);
  const userAgent = getString("user-agent", "Googlebot");
  const strict = getBool("strict", false);

  const report = new Report({ name: "check-redirect-chains", strict });

  for (const route of routes) {
    const chain = await walkChain(route.left, { userAgent });
    evaluateChain(report, route.left, chain, { maxHops, expectedTo: route.right });
  }

  return report;
});
