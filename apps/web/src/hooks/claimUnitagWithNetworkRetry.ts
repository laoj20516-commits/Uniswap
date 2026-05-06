import type { SignMessageFunc } from 'uniswap/src/data/utils'
import type { ClaimUnitagResult, UnitagClaim, UnitagClaimContext } from 'uniswap/src/features/unitags/types'
import { getLogger } from 'utilities/src/logger/logger'
import { sleep } from 'utilities/src/time/timing'

export const UNITAG_CLAIM_MAX_ATTEMPTS = 3
export const UNITAG_CLAIM_RETRY_BASE_MS = 400

export type ClaimUnitagInvoke = (
  claim: UnitagClaim,
  context: UnitagClaimContext,
  address?: string,
  signMessage?: SignMessageFunc,
) => Promise<ClaimUnitagResult>

/**
 * Retries only when `claimUnitag` returns `retryable: true` (network / transport).
 * Non-retryable results (API error codes) stop after one attempt.
 */
export async function claimUnitagWithNetworkRetry(
  claimUnitag: ClaimUnitagInvoke,
  args: Parameters<ClaimUnitagInvoke>,
): Promise<ClaimUnitagResult> {
  let last: ClaimUnitagResult = {}

  for (let attempt = 1; attempt <= UNITAG_CLAIM_MAX_ATTEMPTS; attempt++) {
    last = await claimUnitag(...args)

    if (!last.claimError) {
      return last
    }

    if (last.retryable !== true) {
      return last
    }

    if (attempt < UNITAG_CLAIM_MAX_ATTEMPTS) {
      const delayMs = Math.min(UNITAG_CLAIM_RETRY_BASE_MS * 2 ** (attempt - 1), 4000)
      getLogger().warn('useSignInWithPasskey', 'claimUnitag', 'retrying after retryable failure', {
        attempt,
        maxAttempts: UNITAG_CLAIM_MAX_ATTEMPTS,
        delayMs,
      })
      await sleep(delayMs)
    }
  }

  return last
}
