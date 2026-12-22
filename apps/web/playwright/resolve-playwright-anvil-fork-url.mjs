/**
 * Playwright Anvil fork upstream — isolated from dev `.env.local` MAINNET_RPC_URL (often Infura).
 *
 * Permit2 E2E generates heavy archive eth_call load; Infura single-URL `--pinned` forks hit 429 and
 * stall the swap pipeline (confirmSwapReview polls until test timeout).
 */
import {
  MAINNET_FORK_PUBLIC_FALLBACK_URLS_E2E,
  isRejectedPlaywrightE2eForkUrl,
} from '../scripts/anvilForkUrlCandidates.mjs'

export const DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL = MAINNET_FORK_PUBLIC_FALLBACK_URLS_E2E[0]

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function resolvePlaywrightAnvilForkUrl(env = process.env) {
  const explicit = env.PLAYWRIGHT_ANVIL_FORK_URL?.trim()
  if (explicit) {
    if (isRejectedPlaywrightE2eForkUrl(explicit)) {
      return DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL
    }
    return explicit
  }
  return DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL
}
