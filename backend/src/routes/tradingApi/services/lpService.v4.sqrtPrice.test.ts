import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { LPNotImplementedError } from './lpService.js'

jest.mock('../../../services/v4PoolStateViewService.js', () => ({
  fetchV4PoolSlot0FromStateView: jest.fn(),
  fetchV4PoolStateFromStateView: jest.fn(),
  fetchV4PoolSpotPricesFromStateView: jest.fn(),
  normalizeV4PoolIdBytes32: jest.fn((id: string) => id),
}))

jest.mock('../../../services/v4PoolKeyUtils.js', () => ({
  computeV4PoolIdFromPoolKey: jest.fn(() => `0x${'11'.repeat(32)}`),
  resolveV4TickSpacingFromPoolId: jest.fn(() => 60),
}))

import { fetchV4PoolSlot0FromStateView } from '../../../services/v4PoolStateViewService.js'
import { resolveSqrtPriceX96ForV4Liquidity } from './lpService.v4.js'

const mockedSlot0 = fetchV4PoolSlot0FromStateView as jest.MockedFunction<
  typeof fetchV4PoolSlot0FromStateView
>

describe('resolveSqrtPriceX96ForV4Liquidity', () => {
  beforeEach(() => {
    mockedSlot0.mockReset()
  })

  const base = {
    chainId: 1,
    currency0: '0x0000000000000000000000000000000000000000',
    currency1: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    fee: 3000,
    tickSpacing: 60,
    hooks: '0x0000000000000000000000000000000000000000',
  }

  it('should prefer explicit requestSqrt over StateView for create seeding', async () => {
    mockedSlot0.mockResolvedValue({
      sqrtPriceX96: '999',
      tick: 1,
      protocolFee: 0,
      lpFee: 3000,
    })
    const sqrt = await resolveSqrtPriceX96ForV4Liquidity({
      ...base,
      requestSqrt: 12345n,
      allowMidRangeFallback: true,
    })
    expect(sqrt).toBe(12345n)
    expect(mockedSlot0).not.toHaveBeenCalled()
  })

  it('should prefer on-chain StateView over client sqrt for increase', async () => {
    mockedSlot0.mockResolvedValue({
      sqrtPriceX96: '3207989918599918700969750',
      tick: -202299,
      protocolFee: 0,
      lpFee: 3000,
    })
    const sqrt = await resolveSqrtPriceX96ForV4Liquidity({
      ...base,
      requestSqrt: 12345n,
      allowMidRangeFallback: false,
    })
    expect(sqrt).toBe(3207989918599918700969750n)
    expect(mockedSlot0).toHaveBeenCalled()
  })

  it('should use on-chain StateView slot0 when requestSqrt is missing', async () => {
    mockedSlot0.mockResolvedValue({
      sqrtPriceX96: '3207989918599918700969750',
      tick: -202299,
      protocolFee: 0,
      lpFee: 3000,
    })
    const sqrt = await resolveSqrtPriceX96ForV4Liquidity({
      ...base,
      allowMidRangeFallback: false,
    })
    expect(sqrt).toBe(3207989918599918700969750n)
  })

  it('should use currentTick when StateView is unavailable', async () => {
    mockedSlot0.mockResolvedValue(null)
    const { TickMath } = await import('@laotl5342/v3-sdk')
    const sqrt = await resolveSqrtPriceX96ForV4Liquidity({
      ...base,
      currentTick: -202260,
      allowMidRangeFallback: false,
    })
    expect(sqrt).toBe(BigInt(TickMath.getSqrtRatioAtTick(-202260).toString()))
  })

  it('should reject increase path without price sources (no mid-range invent)', async () => {
    mockedSlot0.mockResolvedValue(null)
    await expect(
      resolveSqrtPriceX96ForV4Liquidity({
        ...base,
        allowMidRangeFallback: false,
      }),
    ).rejects.toBeInstanceOf(LPNotImplementedError)
  })

  it('should allow create-only mid-range fallback at tick 0', async () => {
    mockedSlot0.mockResolvedValue(null)
    const { TickMath } = await import('@laotl5342/v3-sdk')
    const sqrt = await resolveSqrtPriceX96ForV4Liquidity({
      ...base,
      allowMidRangeFallback: true,
    })
    expect(sqrt).toBe(BigInt(TickMath.getSqrtRatioAtTick(0).toString()))
  })
})

describe('Permit2 BigNumber coerce smoke', () => {
  it('should keep BigNumber.gte available after bigint coerce', () => {
    const bn = BigNumber.from(1_700_000_000n.toString())
    expect(bn.gt(1_600_000_000)).toBe(true)
  })
})
