// post-deploy-smoke entrypoint.
import { getString, getList, getBool, parsePairs, runAction } from "../../../src/lib/action";
import { runSmoke, type CriticalUrl } from "./smoke";

void runAction(async () => {
  const baseUrl = getString("base-url");
  if (!baseUrl) throw new Error("Input `base-url` is required");

  const userAgent = getString("user-agent", "Googlebot");
  const strict = getBool("strict", false);
  const expectedHash = getString("expected-hash") || undefined;
  const alsoCheck = getList("also-check");

  // Critical URLs: `url` (expect 200) or `url -> 404` to assert a specific status.
  const criticalUrls: CriticalUrl[] = parsePairs(getString("urls"), "url", "status").map((p) => ({
    url: p.left,
    expectedStatus: p.right ? Number(p.right) : 200,
  }));

  return runSmoke({ baseUrl, userAgent, strict, expectedHash, criticalUrls, alsoCheck });
});
