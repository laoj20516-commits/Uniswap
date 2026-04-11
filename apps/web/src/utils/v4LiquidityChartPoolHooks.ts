import { Hook } from '@uniswap/v4-sdk'
import { isAddress } from '@ethersproject/address'
import { HOOKS_ADDRESSES_ALLOWLIST } from '../../../../packages/routing-api/lib/util/hooksAddressesAllowlist'
import { ZERO_ADDRESS } from 'constants/misc'
import { isSameAddress } from 'utilities/src/addresses'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const ZERO = ZERO_ADDRESS.toLowerCase()

export type V4LiquidityChartPoolHookResolution = {
  /** When false, skip `Pool.getOutputAmount` tick TVL math (return zeros). */
  canUseSdkSwapSimulation: boolean
  /** Argument for `PoolV4` constructor `hooks` field during chart simulation. */
  poolHooksForSimulation: string
  /**
   * True when on-chain hook is non-zero but we simulate with `address(0)` (routing allowlist + hook has swap flags).
   * Numbers are vanilla CLMM, not on-chain swap quote.
   */
  isVanillaApproximation: boolean
  /** PoolKey.hooks as deployed (lowercase); used by V4SqrtLimitQuoter `eth_call`. */
  onChainPoolHooksAddress: string
}

function normalizeHooks(hooks?: string): string {
  const h = (hooks?.trim() || ZERO_ADDRESS).toLowerCase()
  return h === '' ? ZERO : h
}

function isOnRoutingV4HookAllowlist(chainId: UniverseChainId, hookLower: string): boolean {
  const list = (HOOKS_ADDRESSES_ALLOWLIST as Readonly<Partial<Record<number, readonly string[]>>>)[chainId]
  if (!list?.length) {
    return false
  }
  return list.some((a) => a.toLowerCase() === hookLower)
}

/**
 * Decide how V4 liquidity bar / density chart should run `v4-sdk` `Pool.getOutputAmount`:
 * - Hookless: vanilla CLMM, pool key matches chain.
 * - Hooks without BeforeSwap/AfterSwap (per address flag bits): use real hook address; SDK uses `v3Swap` (same as routable pools in routing-api).
 * - Swap-permission hooks on {@link HOOKS_ADDRESSES_ALLOWLIST}: vanilla approximation with `address(0)` (SDK would throw with real hook).
 * - Otherwise: do not simulate (unknown / non-allowlisted hooked pools).
 */
export function resolveV4LiquidityChartPoolHooks(
  onChainHooks: string | undefined,
  chainId: UniverseChainId,
): V4LiquidityChartPoolHookResolution {
  const hookLower = normalizeHooks(onChainHooks)

  if (!isAddress(hookLower)) {
    return {
      canUseSdkSwapSimulation: false,
      poolHooksForSimulation: ZERO_ADDRESS,
      isVanillaApproximation: false,
      onChainPoolHooksAddress: ZERO_ADDRESS,
    }
  }

  if (isSameAddress(hookLower, ZERO_ADDRESS)) {
    return {
      canUseSdkSwapSimulation: true,
      poolHooksForSimulation: ZERO_ADDRESS,
      isVanillaApproximation: false,
      onChainPoolHooksAddress: ZERO_ADDRESS,
    }
  }

  try {
    if (!Hook.hasSwapPermissions(hookLower)) {
      return {
        canUseSdkSwapSimulation: true,
        poolHooksForSimulation: hookLower,
        isVanillaApproximation: false,
        onChainPoolHooksAddress: hookLower,
      }
    }
  } catch {
    return {
      canUseSdkSwapSimulation: false,
      poolHooksForSimulation: ZERO_ADDRESS,
      isVanillaApproximation: false,
      onChainPoolHooksAddress: ZERO_ADDRESS,
    }
  }

  if (isOnRoutingV4HookAllowlist(chainId, hookLower)) {
    return {
      canUseSdkSwapSimulation: true,
      poolHooksForSimulation: ZERO_ADDRESS,
      isVanillaApproximation: true,
      onChainPoolHooksAddress: hookLower,
    }
  }

  return {
    canUseSdkSwapSimulation: false,
    poolHooksForSimulation: ZERO_ADDRESS,
    isVanillaApproximation: false,
    onChainPoolHooksAddress: hookLower,
  }
}
