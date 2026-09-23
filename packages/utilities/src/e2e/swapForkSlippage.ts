/**
 * Anvil fork E2E custom slippage seeded via production `TransactionSettingsContext`.
 * Value matches `QUOTE_SLIPPAGE_TOLERANCE_MAX` in `@uniswap/trading-api-route-types`
 * (re-exported by `packages/uniswap/src/constants/transactions.ts`).
 */
export const E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT = 20

/** Universal Router / V3 revert selector when minAmountOut is too high (SOR SlippageTooLow). */
export const E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR = '0x39d35496'

/** Permit2 `AllowanceExpired()` — common when automine=false E2E waits stale permit past expiration. */
export const E2E_PERMIT2_ALLOWANCE_EXPIRED_SELECTOR = '0xd81b2f2e'
