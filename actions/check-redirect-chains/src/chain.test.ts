import { describe, it, expect } from "vitest";
import { Report } from "../../../src/lib/report";
import { evaluateChain, renderChain, type RedirectHop } from "./chain";

function evalChain(chain: RedirectHop[], maxHops = 1, expectedTo?: string) {
  const report = new Report({ name: "check-redirect-chains" });
  evaluateChain(report, chain[0]?.url ?? "from", chain, { maxHops, expectedTo });
  return report;
}

const hop = (url: string, status: number, location: string | null = null): RedirectHop => ({ url, status, location });

describe("evaluateChain (pure)", () => {
  it("passes a clean single 301 -> 200", () => {
    const r = evalChain([
      hop("http://x.com/old", 301, "https://x.com/new"),
      hop("https://x.com/new", 200),
    ]);
    expect(r.ok).toBe(true);
  });

  it("passes a direct 200 (zero hops)", () => {
    expect(evalChain([hop("https://x.com/a", 200)]).ok).toBe(true);
  });

  it("fails the http -> https -> www -> trailing-slash 3-hop chain", () => {
    const r = evalChain([
      hop("http://x.com/p", 301, "https://x.com/p"),
      hop("https://x.com/p", 301, "https://www.x.com/p"),
      hop("https://www.x.com/p", 301, "https://www.x.com/p/"),
      hop("https://www.x.com/p/", 200),
    ]);
    expect(r.findings.some((f) => f.code === "REDIRECT_TOO_MANY_HOPS")).toBe(true);
  });

  it("fails when the chain ends at a non-200", () => {
    const r = evalChain([hop("https://x.com/a", 301, "https://x.com/gone"), hop("https://x.com/gone", 404)]);
    expect(r.findings.some((f) => f.code === "REDIRECT_BAD_TERMINUS")).toBe(true);
  });

  it("fails on a loop", () => {
    const r = evalChain([
      hop("https://x.com/a", 301, "https://x.com/b"),
      hop("https://x.com/b", 301, "https://x.com/a"),
      hop("https://x.com/a", -1),
    ]);
    expect(r.findings.some((f) => f.code === "REDIRECT_LOOP")).toBe(true);
  });

  it("fails when the terminus is not the expected target", () => {
    const r = evalChain(
      [hop("https://x.com/a", 301, "https://x.com/b"), hop("https://x.com/b", 200)],
      1,
      "https://x.com/c",
    );
    expect(r.findings.some((f) => f.code === "REDIRECT_WRONG_TARGET")).toBe(true);
  });
});

describe("renderChain", () => {
  it("renders status-annotated arrows", () => {
    expect(renderChain([hop("a", 301), hop("b", 200)])).toBe("a (301) -> b (200)");
  });
});
