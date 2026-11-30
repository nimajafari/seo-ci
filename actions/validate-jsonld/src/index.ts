// validate-jsonld entrypoint: load each URL or HTML file, then run the pure
// validator over the collected documents.
import { getList, getBool, getString, runAction, InputError } from "../../../src/lib/action";
import { validateJsonLd } from "./jsonld";
import { loadSources } from "./load";

void runAction(async () => {
  const sources = getList("urls");
  if (sources.length === 0) throw new InputError("Input `urls` is required (URLs or HTML file paths, one per line)");

  const consistency = getBool("consistency", false);
  const strict = getBool("strict", false);
  const userAgent = getString("user-agent", "Googlebot");

  const { items, report } = await loadSources(sources, { userAgent, strict });
  return report.merge(validateJsonLd(items, { consistency, strict }));
});
