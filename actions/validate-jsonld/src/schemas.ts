// Loads the shipped schema.org JSON Schemas and compiles an ajv validator per
// type. The schemas are intentionally a pragmatic subset — they assert the
// required fields and field shapes Google actually cares about for rich
// results, not the entire schema.org vocabulary.
import Ajv, { type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import product from "../schemas/product.json";
import article from "../schemas/article.json";
import breadcrumblist from "../schemas/breadcrumblist.json";
import organization from "../schemas/organization.json";
import faqpage from "../schemas/faqpage.json";

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const SCHEMAS: Record<string, object> = {
  Product: product,
  Article: article,
  BreadcrumbList: breadcrumblist,
  Organization: organization,
  FAQPage: faqpage,
};

const validators = new Map<string, ValidateFunction>();
for (const [type, schema] of Object.entries(SCHEMAS)) {
  validators.set(type, ajv.compile(schema));
}

export const KNOWN_TYPES = Object.keys(SCHEMAS);

export function getValidator(type: string): ValidateFunction | undefined {
  return validators.get(type);
}

/** Summarize ajv errors into a single grep-able string. */
export function formatErrors(validate: ValidateFunction): string {
  if (!validate.errors) return "invalid";
  return validate.errors
    .map((e) => `${e.instancePath || "/"} ${e.message ?? ""}`.trim())
    .join("; ");
}
