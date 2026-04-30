import { describe, expect, it } from '@jest/globals'
import { computeV4PoolIdFromPoolKey, resolveV4TickSpacingFromPoolId } from './v4PoolKeyUtils.js'

describe('resolveV4TickSpacingFromPoolId', () => {
  it('uses static fee→tickSpacing when poolId is absent', () => {
    const ts = resolveV4TickSpacingFromPoolId({
      currency0: '0x0000000000000000000000000000000000000000',
      currency1: '0xf0bb20865277abd641a307ece5ee04e79073416c',
      fee: 3000,
      hooks: '0x0000000000000000000000000000000000000000',
      poolId: null,
    })
    expect(ts).toBe(60)
  })

  it('round-trips pool id for canonical v4 PoolKey (zero hooks, 0.05% tier)', () => {
    const currency0 = '0x0000000000000000000000000000000000000000'
    const currency1 = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
    const fee = 500
    const hooks = '0x0000000000000000000000000000000000000000'
    const tickSpacing = 10
    const poolId = computeV4PoolIdFromPoolKey({ currency0, currency1, fee, tickSpacing, hooks })
    const resolved = resolveV4TickSpacingFromPoolId({ currency0, currency1, fee, hooks, poolId })
    expect(resolved).toBe(tickSpacing)
    expect(computeV4PoolIdFromPoolKey({ currency0, currency1, fee, tickSpacing: resolved, hooks }).toLowerCase()).toBe(
      poolId.toLowerCase(),
    )
  })
})
