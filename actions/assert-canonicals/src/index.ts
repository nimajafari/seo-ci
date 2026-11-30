// assert-canonicals entrypoint.
import { getString, getBool, parsePairs, runAction, InputError } from "../../../src/lib/action";
import type { CanonicalForm } from "../../../src/lib/url";
import { checkCanonicals } from "./run";

void runAction(async () => {
  const pairs = parsePairs(getString("urls"), "url", "expected");
  if (pairs.length === 0) throw new InputError("Input `urls` is required (one URL or `url -> expected` per line)");

  const canonicalForm = (getString("canonical-form", "any") as CanonicalForm) || "any";
  const userAgent = getString("user-agent", "Googlebot");
  const strict = getBool("strict", false);

  return checkCanonicals(pairs, { canonicalForm, userAgent, strict });
});
