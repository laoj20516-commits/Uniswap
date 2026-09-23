import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { DecreaseLPPositionRequest } from '../../../types/tradingApi.js'
import { LPNotImplementedError } from './lpService.js'

jest.mock('../../../services/v4PoolStateViewService.js', () => ({
  fetchV4PoolSlot0FromStateView: jest.fn(async () => null),
  fetchV4PoolStateFromStateView: jest.fn(async () => null),
  fetchV4PoolSpotPricesFromStateView: jest.fn(async () => null),
  normalizeV4PoolIdBytes32: jest.fn((id: string) => id),
}))

jest.mock('../../../utils/rpc.js', () => ({
  getRpcProviderByChainIdForQuote: jest.fn(() => null),
}))

import { decreaseLPPositionV4 } from './lpService.v4.js'

describe('decreaseLPPositionV4', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  const baseRequest: DecreaseLPPositionRequest = {
    // OpenAPI ProtocolItems.V4 — string enum requires enum-typed assignment
    protocol: 'V4' as DecreaseLPPositionRequest['protocol'],
    chainId: 1,
    tokenId: 1,
    walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
    positionLiquidity: '1000000',
    position: {
      tickLower: -887220,
      tickUpper: 887220,
      pool: {
        token0: '0x0000000000000000000000000000000000000000',
        token1: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        fee: 3000,
        tickSpacing: 60,
        hooks: '0x0000000000000000000000000000000000000000',
      },
    },
  }

  it('should reject liquidityPercentageToDecrease outside (0, 1]', async () => {
    await expect(
      decreaseLPPositionV4({ ...baseRequest, liquidityPercentageToDecrease: 50 }),
    ).rejects.toBeInstanceOf(LPNotImplementedError)
    await expect(
      decreaseLPPositionV4({ ...baseRequest, liquidityPercentageToDecrease: 0 }),
    ).rejects.toBeInstanceOf(LPNotImplementedError)
  })

  it('should encode decrease when percentage is a valid fraction', async () => {
    const result = await decreaseLPPositionV4({
      ...baseRequest,
      liquidityPercentageToDecrease: 0.5,
    })
    expect(result.decrease).toBeDefined()
    expect(result.decrease?.to).toMatch(/^0x/i)
    expect((result.decrease?.data ?? '').length).toBeGreaterThan(10)
  })
})
