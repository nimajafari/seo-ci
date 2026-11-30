import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadSources } from "./load";
import { startFixtureServer, type RunningFixtureServer } from "../../../tests/helpers/fixture-server.mjs";

let server: RunningFixtureServer;

beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(async () => {
  await server.close();
});

const opts = { userAgent: "Googlebot", strict: false };

describe("validate-jsonld source loading", () => {
  it("loads 200 URLs and local files", async () => {
    const { items, report } = await loadSources(
      [`${server.origin}/good/page-1.html`, "fixtures/good/page-2.html"],
      opts,
    );
    expect(items).toHaveLength(2);
    expect(report.findings).toHaveLength(0);
  });

  it("fails a URL that does not answer 200 instead of validating the error page", async () => {
    const { items, report } = await loadSources([`${server.origin}/good/does-not-exist.html`], opts);
    expect(items).toHaveLength(0);
    expect(report.ok).toBe(false);
    expect(report.findings[0].code).toBe("JSONLD_FETCH");
  });

  it("reports an unreadable source and keeps going", async () => {
    const { items, report } = await loadSources(["./no/such/file.html", `${server.origin}/good/page-1.html`], opts);
    expect(items).toHaveLength(1);
    expect(report.findings.map((f) => f.code)).toEqual(["JSONLD_FETCH"]);
  });
});
