import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Report } from "../../../src/lib/report";
import { walkChain } from "./walk";
import { evaluateChain } from "./chain";
import { startFixtureServer, type RunningFixtureServer } from "../../../tests/helpers/fixture-server.mjs";

let server: RunningFixtureServer;
beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(async () => {
  await server.close();
});

describe("walkChain (URL mode, live fixture server)", () => {
  it("walks a clean single hop to a 200", async () => {
    const chain = await walkChain(`${server.origin}/good/old-page`, { userAgent: "Googlebot" });
    const redirects = chain.filter((h) => h.status >= 300 && h.status < 400);
    expect(redirects).toHaveLength(1);
    expect(chain[chain.length - 1].status).toBe(200);

    const report = new Report({ name: "check-redirect-chains" });
    evaluateChain(report, `${server.origin}/good/old-page`, chain, { maxHops: 1 });
    expect(report.ok, report.toText()).toBe(true);
  });

  it("walks the broken 3-hop chain and fails it", async () => {
    const from = `${server.origin}/broken/hop-a`;
    const chain = await walkChain(from, { userAgent: "Googlebot" });
    const redirects = chain.filter((h) => h.status >= 300 && h.status < 400);
    expect(redirects).toHaveLength(3);

    const report = new Report({ name: "check-redirect-chains" });
    evaluateChain(report, from, chain, { maxHops: 1 });
    expect(report.findings.some((f) => f.code === "REDIRECT_TOO_MANY_HOPS")).toBe(true);
  });

  it("records a network failure as a finding instead of throwing", async () => {
    // Port 9 (discard) on loopback refuses the connection immediately.
    const from = "http://127.0.0.1:9/";
    const chain = await walkChain(from, { userAgent: "Googlebot" });
    expect(chain).toHaveLength(1);
    expect(chain[0].error).toBeTruthy();

    const report = new Report({ name: "check-redirect-chains" });
    evaluateChain(report, from, chain, { maxHops: 1 });
    expect(report.findings.map((f) => f.code)).toEqual(["REDIRECT_FETCH_FAILED"]);
  });
});
