/**
 * Shared Anvil / Playwright test EOA (Foundry default mnemonic account #8).
 * Keep this module free of Anvil RPC / fork warmup side effects so wagmi E2E wiring
 * can import the address without pulling bytecode seeding into the web bundle.
 */
export const PLAYWRIGHT_ANVIL_TEST_WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f' as const

/** Foundry default private key for account #8 — same EOA as {@link PLAYWRIGHT_ANVIL_TEST_WALLET}. */
export const PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY =
  '0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97' as const
