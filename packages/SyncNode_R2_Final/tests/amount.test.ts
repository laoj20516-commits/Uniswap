import { describe, expect, it } from "vitest";
import { UINT160_MAX, positiveUint160, uint48, uint160 } from "../src/amount.js";

describe("Permit2 numeric bounds", () => {
  it("accepts uint160 max", () => expect(uint160(UINT160_MAX)).toBe(UINT160_MAX));
  it("rejects uint160 overflow", () => expect(() => uint160(UINT160_MAX + 1n)).toThrow());
  it("rejects positive zero", () => expect(() => positiveUint160(0n)).toThrow());
  it("accepts uint48 max", () => expect(uint48((1n << 48n) - 1n)).toBe((1n << 48n) - 1n));
});
