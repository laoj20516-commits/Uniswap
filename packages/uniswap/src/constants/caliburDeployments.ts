
/**
 * Official Uniswap Calibur EIP-7702 implementation (singleton, all supported networks).
 *
 * Source of truth: https://developers.uniswap.org/docs/protocols/smart-wallet/deployments
 * Repository: https://github.com/Uniswap/calibur (v1.0.0, commit 35d80918…)
 *
 * Runtime apps read `UNISWAP_DELEGATION_ADDRESS` from env (`.env.defaults`); this constant is for
 * tests and parity checks against the published deployment table — not a second runtime default.
 */
export const OFFICIAL_CALIBUR_DELEGATION_ADDRESS =
  '0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00' as `0x${string}`
