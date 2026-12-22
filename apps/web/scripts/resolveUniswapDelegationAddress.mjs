/**
 * Production-official Uniswap EIP-7702 delegation implementation address (designator target).
 *
 * Same source as app.uniswap.org / Trading API WALL-6592: `.env.defaults` and
 * `UNISWAP_DELEGATION_ADDRESS` / `REACT_APP_UNISWAP_DELEGATION_ADDRESS`.
 *
 * Local Anvil and local backend each read this config independently — Anvil does not
 * call local `check_delegation` to discover the address (that would be circular).
 */

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function resolveUniswapDelegationAddress(env = process.env) {
  const addr =
    env.REACT_APP_UNISWAP_DELEGATION_ADDRESS?.trim() ||
    env.UNISWAP_DELEGATION_ADDRESS?.trim() ||
    ''
  if (!addr || !/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    throw new Error(
      'UNISWAP_DELEGATION_ADDRESS not configured. Set UNISWAP_DELEGATION_ADDRESS / REACT_APP_UNISWAP_DELEGATION_ADDRESS in .env.defaults (WALL-6592 / official Trading API latestDelegationAddress).',
    )
  }
  return addr
}
