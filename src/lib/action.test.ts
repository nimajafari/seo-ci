import { describe, it, expect, afterEach } from "vitest";
import { getNumber, getOptionalNumber, parsePairs, splitList } from "./action";

// @actions/core reads inputs from INPUT_<NAME> environment variables.
const setInput = (name: string, value: string) => {
  process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] = value;
};

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("INPUT_")) delete process.env[k];
});

describe("numeric inputs", () => {
  it("uses the fallback only when the input is empty", () => {
    expect(getNumber("max-hops", 1)).toBe(1);
    setInput("max-hops", "3");
    expect(getNumber("max-hops", 1)).toBe(3);
  });

  it("throws on a malformed number instead of silently defaulting", () => {
    setInput("max-hops", "one");
    expect(() => getNumber("max-hops", 1)).toThrow(/max-hops.*must be a number/);
  });

  it("never disables an optional budget because of a typo", () => {
    expect(getOptionalNumber("lcp-budget")).toBeUndefined();
    setInput("lcp-budget", "2.5s");
    expect(() => getOptionalNumber("lcp-budget")).toThrow(/lcp-budget/);
  });
});

describe("list and pair inputs", () => {
  it("splits on newlines and commas", () => {
    expect(splitList(" a\nb, c\n\n")).toEqual(["a", "b", "c"]);
  });

  it("parses `from -> to` lines and skips comments", () => {
    const pairs = parsePairs("# routes\nhttp://a/ -> https://b/\nhttps://c/\n", "from", "to");
    expect(pairs).toEqual([
      { left: "http://a/", right: "https://b/" },
      { left: "https://c/", right: undefined },
    ]);
  });

  it("accepts a JSON array", () => {
    expect(parsePairs('[{"from":"a","to":"b"},["c","d"]]', "from", "to")).toEqual([
      { left: "a", right: "b" },
      { left: "c", right: "d" },
    ]);
  });
});

describe("runAction error reporting", () => {
  it("reports an InputError without a stack trace", async () => {
    const { runAction, InputError } = await import("./action");
    const lines: string[] = [];
    const write = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string) => (lines.push(String(chunk)), true)) as typeof process.stdout.write;
    try {
      await runAction(() => {
        throw new InputError("Input `x` is required");
      });
    } finally {
      process.stdout.write = write;
      process.exitCode = 0;
    }
    const out = lines.join("");
    expect(out).toContain("::error::Input `x` is required");
    expect(out).not.toContain(" at ");
  });
});
