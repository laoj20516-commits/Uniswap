import { describe, expect, it } from "vitest";
import { delegationDesignator, isDelegatedTo } from "../src/gas/eip7702.js";
import { TOKEN } from "./fixtures.js";
const DELEGATE = "0x0000000000000000000000000000000000001234" as const;

describe("delegation designator", () => {
  it("should match only 0xef0100 || delegate, case-insensitively", () => {
    const code = delegationDesignator(DELEGATE);
    expect(code).toBe("0xef01000000000000000000000000000000000000001234");
    expect(isDelegatedTo(code, DELEGATE)).toBe(true);
    expect(isDelegatedTo(`0x${code.slice(2).toUpperCase()}`, DELEGATE)).toBe(true);
    expect(isDelegatedTo(undefined, DELEGATE)).toBe(false);
    expect(isDelegatedTo("0x", DELEGATE)).toBe(false);
    expect(isDelegatedTo(delegationDesignator(TOKEN), DELEGATE)).toBe(false);
  });
});
