// validate-jsonld entrypoint: load each URL or HTML file, then run the pure
// validator over the collected documents.
import { getList, getBool, runAction } from "../../../src/lib/action";
import { loadResource } from "../../../src/lib/http";
import { validateJsonLd, type JsonLdSource } from "./jsonld";

void runAction(async () => {
  const sources = getList("urls");
  if (sources.length === 0) throw new Error("Input `urls` is required (URLs or HTML file paths, one per line)");

  const consistency = getBool("consistency", false);
  const strict = getBool("strict", false);
  const userAgent = "Googlebot";

  const items: JsonLdSource[] = [];
  for (const source of sources) {
    const { body } = await loadResource(source, { userAgent });
    items.push({ source, html: body });
  }

  return validateJsonLd(items, { consistency, strict });
});
