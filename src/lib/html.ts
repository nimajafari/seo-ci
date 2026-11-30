// HTML extraction helpers built on cheerio. These pull out exactly the SEO
// signals the gates assert on: the canonical link, the meta-robots directive,
// JSON-LD blocks, and visible body text (for JSON-LD consistency checks).
import * as cheerio from "cheerio";

export interface JsonLdBlock {
  /** Index of the <script> in document order (for error messages). */
  index: number;
  raw: string;
}

export interface MetaRobots {
  /** The raw content of the most relevant robots meta, lowercased. */
  content: string | null;
  noindex: boolean;
  nofollow: boolean;
}

function load(html: string): cheerio.CheerioAPI {
  return cheerio.load(html);
}

/** The href of <link rel="canonical">, resolved against `baseUrl` if given. */
export function extractHtmlCanonical(html: string, baseUrl?: string): string | null {
  const $ = load(html);
  const href = $('link[rel~="canonical" i]').first().attr("href");
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  if (baseUrl) {
    try {
      return new URL(trimmed, baseUrl).toString();
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

/** Count canonical links — more than one is itself a defect. */
export function countHtmlCanonicals(html: string): number {
  return load(html)('link[rel~="canonical" i]').length;
}

/**
 * Resolve the effective meta-robots directive. Honors a generic
 * <meta name="robots"> and the Googlebot-specific override.
 */
export function extractMetaRobots(html: string, userAgentToken = "googlebot"): MetaRobots {
  const $ = load(html);
  const tokens: string[] = [];
  $("meta[name]").each((_, el) => {
    const name = ($(el).attr("name") || "").toLowerCase();
    if (name === "robots" || name === userAgentToken.toLowerCase()) {
      const content = ($(el).attr("content") || "").toLowerCase();
      tokens.push(...content.split(",").map((t) => t.trim()));
    }
  });
  const content = tokens.length ? tokens.join(",") : null;
  return {
    content,
    noindex: tokens.includes("noindex") || tokens.includes("none"),
    nofollow: tokens.includes("nofollow") || tokens.includes("none"),
  };
}

/** Every <script type="application/ld+json"> block, in document order. */
export function extractJsonLdBlocks(html: string): JsonLdBlock[] {
  const $ = load(html);
  const blocks: JsonLdBlock[] = [];
  $('script[type="application/ld+json"]').each((index, el) => {
    blocks.push({ index, raw: $(el).text() });
  });
  return blocks;
}

/** Collapsed, lowercased visible text — used for JSON-LD consistency checks. */
export function extractVisibleText(html: string): string {
  const $ = load(html);
  $("script, style, noscript, template").remove();
  return $("body").text().replace(/\s+/g, " ").trim().toLowerCase();
}

/** The <title> text, or null. */
export function extractTitle(html: string): string | null {
  const title = load(html)("title").first().text().trim();
  return title || null;
}
