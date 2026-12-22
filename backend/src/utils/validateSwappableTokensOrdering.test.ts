import { describe, expect, it } from '@jest/globals'

import { POLYGON_CANONICAL_WETH_ADDRESS } from '../routes/tradingApi/config/officialCrossChainEthBridging.js'
import { getExpectedMainnetNativeSwappableChainOrder } from '../routes/tradingApi/config/swappableTokensConfig.js'
import { SafetyLevel, type GetSwappableTokensResponse } from '../types/tradingApi.js'
import {
  validateSwappableTokensOrdering,
  validateSwappableTokensResponseOrdering,
} from './validateTradingApiResponse.js'

const project = { logo: null, safetyLevel: SafetyLevel.VERIFIED, isSpam: false }

function nativeEthRow(chainId: number): GetSwappableTokensResponse['tokens'][number] {
  return {
    chainId,
    address: '0x0000000000000000000000000000000000000000',
    symbol: 'ETH',
    name: 'Ether',
    decimals: 18,
    isSpam: false,
    project,
  }
}

/** Minimal response matching local mainnet-native display order (Arbitrum before Optimism). */
function mainnetNativeDisplayOrderResponse(): GetSwappableTokensResponse {
  return {
    requestId: 'test',
    tokens: [
      nativeEthRow(1),
      nativeEthRow(42161),
      nativeEthRow(10),
      nativeEthRow(8453),
    ],
  }
}

describe('validateSwappableTokensOrdering (mainnet native ETH)', () => {
  it('should accept official cross-network display chain order', () => {
    const result = validateSwappableTokensOrdering(
      mainnetNativeDisplayOrderResponse(),
      getExpectedMainnetNativeSwappableChainOrder(),
    )
    expect(result).toEqual({ valid: true })
  })

  it('should accept Polygon canonical WETH as first token on chain 137', () => {
    const result = validateSwappableTokensOrdering(
      {
        requestId: 'test',
        tokens: [
          nativeEthRow(1),
          nativeEthRow(42161),
          {
            chainId: 137,
            address: POLYGON_CANONICAL_WETH_ADDRESS,
            symbol: 'WETH',
            name: 'Wrapped Ether',
            decimals: 18,
            isSpam: false,
            project,
          },
        ],
      },
      getExpectedMainnetNativeSwappableChainOrder(),
    )
    expect(result).toEqual({ valid: true })
  })

  it('should reject configuredSubgraphChainIds order for mainnet native response', () => {
    const wrongOrder = [1, 10, 56, 130, 137, 143, 1868, 8453, 42161, 42220, 43114, 324]
    const result = validateSwappableTokensOrdering(
      mainnetNativeDisplayOrderResponse(),
      wrongOrder,
    )
    expect(result.valid).toBe(false)
  })
})

describe('validateSwappableTokensResponseOrdering', () => {
  it('should use official mainnet native order when tokenInChainId is 1', () => {
    const result = validateSwappableTokensResponseOrdering(mainnetNativeDisplayOrderResponse(), {
      isNativeToken: true,
      tokenInChainId: 1,
    })
    expect(result).toEqual({ valid: true })
  })

  it('should skip ordering check for non-native tokenIn', () => {
    const result = validateSwappableTokensResponseOrdering(
      { requestId: 'test', tokens: [] },
      { isNativeToken: false, tokenInChainId: 1 },
    )
    expect(result).toEqual({ valid: true })
  })
})
