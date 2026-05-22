// validate-robots action entrypoint: read inputs, fetch/read the robots.txt,
// run the pure check, and let finishAction emit annotations + outputs and set
// the step's pass/fail state.
import * as core from "@actions/core";
import { getString, getList, getBool, runAction } from "../../../src/lib/action";
import { loadResource, isUrl } from "../../../src/lib/http";
import { checkRobots } from "./check";

void runAction(async () => {
  const robotsInput = getString("robots");
  if (!robotsInput) throw new Error("Input `robots` (file path or URL) is required");

  const userAgent = getString("user-agent", "Googlebot");
  const strict = getBool("strict", false);
  const allowCatchallDisallow = getBool("allow-catchall-disallow", false);
  const allowed = getList("allowed");
  const blocked = getList("blocked");
  const siteUrl = getString("site-url");

  // Resolve the robots URL + origin used to evaluate path-only targets.
  let robotsUrl: string;
  let origin: string;
  if (isUrl(robotsInput)) {
    robotsUrl = robotsInput;
    origin = new URL(robotsInput).origin;
  } else {
    origin = siteUrl ? new URL(siteUrl).origin : "https://example.com";
    robotsUrl = new URL("/robots.txt", origin).toString();
  }

  const { body, fromUrl, result } = await loadResource(robotsInput, { userAgent });
  if (fromUrl && result && result.status >= 400) {
    core.warning(
      `Fetching ${robotsInput} returned HTTP ${result.status}; treating as allow-all per spec`,
    );
  }

  return checkRobots({
    content: body,
    robotsUrl,
    origin,
    allowed,
    blocked,
    userAgent,
    strict,
    allowCatchallDisallow,
  });
});
