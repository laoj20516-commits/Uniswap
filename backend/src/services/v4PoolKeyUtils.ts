/**
 * V4 pool id (bytes32) from canonical PoolKey — matches PoolIdLibrary.toId(keccak256(abi.encode(poolKey))).
 */

import { encodeAbiParameters, keccak256, type Address } from 'viem'

export function computeV4PoolIdFromPoolKey(params: {
  currency0: string
  currency1: string
  fee: number
  tickSpacing: number
  hooks: string
}): string {
  const c0 = params.currency0.trim().toLowerCase() as Address
  const c1 = params.currency1.trim().toLowerCase() as Address
  const hooks = params.hooks.trim().toLowerCase() as Address
  const encoded = encodeAbiParameters(
    [
      { type: 'address', name: 'currency0' },
      { type: 'address', name: 'currency1' },
      { type: 'uint24', name: 'fee' },
      { type: 'int24', name: 'tickSpacing' },
      { type: 'address', name: 'hooks' },
    ],
    [c0, c1, params.fee, params.tickSpacing, hooks],
  )
  return keccak256(encoded)
}

/** 常见 v4 fee↔tickSpacing；链上动态 fee 时优先用 poolId 反推 */
const TICK_SPACING_CANDIDATES: readonly number[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 20, 24, 25, 30, 33, 40, 44, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100,
  120, 150, 200, 250, 500, 2000,
]

/**
 * 用链上 poolId（bytes32）反推 tickSpacing；失败时按静态 fee 档位回退。
 */
export function resolveV4TickSpacingFromPoolId(params: {
  currency0: string
  currency1: string
  fee: number
  hooks: string
  poolId?: string | null
}): number {
  const want = params.poolId?.trim().toLowerCase()
  if (want?.startsWith('0x') && want.length === 66) {
    for (const ts of TICK_SPACING_CANDIDATES) {
      const id = computeV4PoolIdFromPoolKey({
        currency0: params.currency0,
        currency1: params.currency1,
        fee: params.fee,
        tickSpacing: ts,
        hooks: params.hooks,
      })
      if (id.toLowerCase() === want) {
        return ts
      }
    }
    for (let ts = 1; ts <= 500; ts += 1) {
      if (TICK_SPACING_CANDIDATES.includes(ts)) {continue}
      const id = computeV4PoolIdFromPoolKey({
        currency0: params.currency0,
        currency1: params.currency1,
        fee: params.fee,
        tickSpacing: ts,
        hooks: params.hooks,
      })
      if (id.toLowerCase() === want) {
        return ts
      }
    }
  }
  const f = params.fee
  if (f === 100) {return 1}
  if (f === 500) {return 10}
  if (f === 3000) {return 60}
  if (f === 10000) {return 200}
  return 60
}
