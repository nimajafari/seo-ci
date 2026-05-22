// Pure JSON-LD validation — operates on HTML strings, no network. Extracts
// every <script type="application/ld+json">, asserts each block is valid JSON
// and (for known schema.org types) a valid shape, and — in consistency mode —
// that the data it declares actually appears on the page.
import { Report } from "../../../src/lib/report";
import { extractJsonLdBlocks, extractVisibleText } from "../../../src/lib/html";
import { KNOWN_TYPES, getValidator, formatErrors } from "./schemas";

export interface JsonLdOptions {
  /** Assert declared Product.name / Article.headline appear in the body text. */
  consistency: boolean;
}

/** The @type value(s) of a node, normalized to a string array. */
export function getTypes(node: any): string[] {
  const t = node?.["@type"];
  if (typeof t === "string") return [t];
  if (Array.isArray(t)) return t.filter((x) => typeof x === "string");
  return [];
}

/** Flatten a parsed JSON-LD payload into its constituent nodes (handles arrays + @graph). */
export function collectNodes(parsed: any): any[] {
  if (Array.isArray(parsed)) return parsed.flatMap((p) => collectNodes(p));
  if (parsed && typeof parsed === "object") {
    if (Array.isArray(parsed["@graph"])) return parsed["@graph"].flatMap((p: any) => collectNodes(p));
    return [parsed];
  }
  return [];
}

const CONSISTENCY_FIELD: Record<string, string> = {
  Product: "name",
  Article: "headline",
};

function checkConsistency(report: Report, type: string, node: any, bodyText: string, source: string): void {
  const field = CONSISTENCY_FIELD[type];
  if (!field) return;
  const value = node[field];
  if (typeof value !== "string" || !value.trim()) return;
  if (!bodyText.includes(value.toLowerCase())) {
    report.error(
      "JSONLD_INCONSISTENT",
      `${type}.${field} "${value}" is declared in JSON-LD but does not appear in the rendered page body`,
      source,
      { type, field, value },
    );
  }
}

/** Validate all JSON-LD in one HTML document, appending findings to `report`. */
export function validateJsonLdInHtml(report: Report, html: string, source: string, opts: JsonLdOptions): void {
  const blocks = extractJsonLdBlocks(html);
  if (blocks.length === 0) {
    report.notice("JSONLD_NONE", "No <script type=application/ld+json> blocks found", source);
    return;
  }

  const bodyText = opts.consistency ? extractVisibleText(html) : "";

  for (const block of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block.raw);
    } catch (err) {
      report.error(
        "JSONLD_INVALID_JSON",
        `JSON-LD block #${block.index} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
        source,
      );
      continue;
    }

    const nodes = collectNodes(parsed);
    if (nodes.length === 0) {
      report.warn("JSONLD_EMPTY", `JSON-LD block #${block.index} contains no nodes`, source);
      continue;
    }

    for (const node of nodes) {
      const types = getTypes(node);
      if (types.length === 0) {
        report.warn("JSONLD_NO_TYPE", `A JSON-LD node in block #${block.index} has no @type`, source);
        continue;
      }
      const known = types.find((t) => KNOWN_TYPES.includes(t));
      if (!known) {
        report.notice("JSONLD_UNKNOWN_TYPE", `No shipped schema for @type ${types.join(", ")}; skipped`, source);
        continue;
      }
      const validate = getValidator(known);
      if (validate && !validate(node)) {
        report.error("JSONLD_SCHEMA_INVALID", `${known} JSON-LD is not a valid shape: ${formatErrors(validate)}`, source);
        continue;
      }
      if (opts.consistency) checkConsistency(report, known, node, bodyText, source);
    }
  }
}

export interface JsonLdSource {
  source: string;
  html: string;
}

/** Validate JSON-LD across many already-loaded HTML documents. */
export function validateJsonLd(items: JsonLdSource[], opts: JsonLdOptions & { strict: boolean }): Report {
  const report = new Report({ name: "validate-jsonld", strict: opts.strict });
  for (const item of items) {
    validateJsonLdInHtml(report, item.html, item.source, opts);
  }
  return report;
}
