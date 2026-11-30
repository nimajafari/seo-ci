// audit-sitemap entrypoint.
import { getString, getNumber, getBool, runAction, InputError } from "../../../src/lib/action";
import { loadResource, isUrl } from "../../../src/lib/http";
import type { CanonicalForm } from "../../../src/lib/url";
import { auditSitemap } from "./audit";

void runAction(async () => {
  const sitemap = getString("sitemap");
  if (!sitemap) throw new InputError("Input `sitemap` (file path or URL) is required");

  const sample = getNumber("sample", 50);
  const canonicalForm = (getString("canonical-form", "any") as CanonicalForm) || "any";
  const maxRedirectHops = getNumber("max-redirect-hops", 0);
  const userAgent = getString("user-agent", "Googlebot");
  const strict = getBool("strict", false);
  const siteUrl = getString("site-url") || undefined;

  // In file mode, optionally evaluate robots from a local file too.
  const robotsInput = getString("robots");
  let robotsContent: string | undefined;
  if (robotsInput && !isUrl(sitemap)) {
    robotsContent = (await loadResource(robotsInput, { userAgent })).body;
  }

  return auditSitemap(sitemap, {
    sample,
    canonicalForm,
    maxRedirectHops,
    userAgent,
    strict,
    robotsContent,
    siteUrl,
  });
});
