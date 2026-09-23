/** Quote amounts from an off-chain quoter; both fields are required when present. */
export type ExpectedQuoteAmounts = {
  expectedAmountIn: string;
  expectedAmountOut: string;
};

/**
 * Validates partial quote payloads from callers. Returns `undefined` when omitted.
 * Throws when only one side of the pair is set (invalid partial quote).
 */
export function parseExpectedQuoteAmounts(
  expectedAmounts?: Partial<ExpectedQuoteAmounts>,
): ExpectedQuoteAmounts | undefined {
  if (expectedAmounts === undefined) {
    return undefined;
  }

  if (!expectedAmounts.expectedAmountIn) {
    throw new Error("expectedAmountIn not set");
  }

  if (!expectedAmounts.expectedAmountOut) {
    throw new Error("expectedAmountOut not set");
  }

  return {
    expectedAmountIn: expectedAmounts.expectedAmountIn,
    expectedAmountOut: expectedAmounts.expectedAmountOut,
  };
}
