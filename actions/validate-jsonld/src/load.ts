// Loads each URL or HTML file for validate-jsonld. A source that can't be
// loaded, or a URL that doesn't answer 200, is a gate failure in its own right:
// validating a 404 page would otherwise report "no JSON-LD" and pass.
import { Report } from "../../../src/lib/report";
import { loadResource } from "../../../src/lib/http";
import type { JsonLdSource } from "./jsonld";

export async function loadSources(
  sources: string[],
  opts: { userAgent: string; strict: boolean },
): Promise<{ items: JsonLdSource[]; report: Report }> {
  const report = new Report({ name: "validate-jsonld", strict: opts.strict });
  const items: JsonLdSource[] = [];

  for (const source of sources) {
    try {
      const { body, result } = await loadResource(source, { userAgent: opts.userAgent });
      if (result && result.status !== 200) {
        report.error("JSONLD_FETCH", `URL returned HTTP ${result.status}`, source, { status: result.status });
        continue;
      }
      items.push({ source, html: body });
    } catch (err) {
      report.error("JSONLD_FETCH", `Could not load source: ${err instanceof Error ? err.message : String(err)}`, source);
    }
  }

  return { items, report };
}
