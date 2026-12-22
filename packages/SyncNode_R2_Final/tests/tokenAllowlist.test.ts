import { decodeFunctionData } from "viem";
import { describe, expect, it } from "vitest";
import { buildSetTokenDisabledCalldata } from "../src/permit2/client.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import { isAllowedToken, parseTokenAllowlist } from "../src/tokenAllowlist.js";
import { OTHER_TOKEN, TOKEN } from "./fixtures.js";

describe("parseTokenAllowlist", () => {
  it("should checksum and trim comma-separated addresses", () => {
    expect(parseTokenAllowlist(` ${TOKEN.toLowerCase()} , ${OTHER_TOKEN} `)).toEqual([TOKEN, OTHER_TOKEN]);
  });

  it("should reject an empty list, duplicates and malformed addresses", () => {
    expect(() => parseTokenAllowlist(" , ")).toThrow(/at least one/);
    expect(() => parseTokenAllowlist(`${TOKEN},${TOKEN.toLowerCase()}`)).toThrow(/duplicate/);
    expect(() => parseTokenAllowlist("0x1234")).toThrow();
  });
});

describe("isAllowedToken", () => {
  it("should match any casing of an allowed token and nothing else", () => {
    expect(isAllowedToken([TOKEN], TOKEN.toLowerCase())).toBe(true);
    expect(isAllowedToken([TOKEN], OTHER_TOKEN)).toBe(false);
  });

  it("should return false for malformed or empty input instead of throwing", () => {
    expect(isAllowedToken([TOKEN], "")).toBe(false);
    expect(isAllowedToken([TOKEN], "not-an-address")).toBe(false);
  });
});

describe("buildSetTokenDisabledCalldata", () => {
  it("should encode setTokenDisabled(token, disabled) for the owner to send", () => {
    const decoded = decodeFunctionData({
      abi: boundedSpenderAbi,
      data: buildSetTokenDisabledCalldata(TOKEN, true),
    });
    expect(decoded.functionName).toBe("setTokenDisabled");
    expect(decoded.args).toEqual([TOKEN, true]);
  });
});
