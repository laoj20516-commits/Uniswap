import { parseExpectedQuoteAmounts } from "./expectedQuoteAmounts.js";

describe("parseExpectedQuoteAmounts", () => {
  it("returns undefined when expectedAmounts is omitted", () => {
    expect(parseExpectedQuoteAmounts(undefined)).toBeUndefined();
  });

  it("returns both fields when the quote pair is complete", () => {
    expect(
      parseExpectedQuoteAmounts({
        expectedAmountIn: "800",
        expectedAmountOut: "900",
      }),
    ).toEqual({
      expectedAmountIn: "800",
      expectedAmountOut: "900",
    });
  });

  it("throws when only expectedAmountIn is set", () => {
    expect(() =>
      parseExpectedQuoteAmounts({
        expectedAmountIn: "800",
      }),
    ).toThrow("expectedAmountOut not set");
  });

  it("throws when only expectedAmountOut is set", () => {
    expect(() =>
      parseExpectedQuoteAmounts({
        expectedAmountOut: "900",
      }),
    ).toThrow("expectedAmountIn not set");
  });
});
