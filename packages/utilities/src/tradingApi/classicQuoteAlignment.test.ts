import type { TokenInRoute, TradingApiRoutePool } from '@uniswap/trading-api-route-types'
import { analyzeClassicQuoteInterfaceAlignment } from 'utilities/src/tradingApi/classicQuoteAlignment.js'
import {
  INTERFACE_CANONICAL_TOKENS,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from 'utilities/src/tradingApi/constants.js'

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

function token(
  partial: Pick<TokenInRoute, 'address' | 'chainId'> & Partial<TokenInRoute>,
): TokenInRoute {
  return {
    symbol: partial.symbol ?? 'TKN',
    decimals: partial.decimals ?? '18',
    ...partial,
  }
}

function v3Hop(tokenIn: TokenInRoute, tokenOut: TokenInRoute): TradingApiRoutePool {
  return {
    type: 'v3-pool',
    tokenIn,
    tokenOut,
    sqrtRatioX96: '0',
    liquidity: '0',
    tickCurrent: '0',
    fee: '3000',
  }
}

describe('analyzeClassicQuoteInterfaceAlignment', () => {
  it('should ignore route WETH when request tokenOut is native placeholder', () => {
    const result = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 1,
      tokenOutChainId: 1,
      tokenIn: USDC_MAINNET,
      tokenOut: NATIVE_ADDRESS_FOR_TRADING_API,
      route: [
        [
          v3Hop(
            token({ address: USDC_MAINNET, chainId: 1, decimals: '6', symbol: 'USDC' }),
            token({ address: WETH_MAINNET, chainId: 1 }),
          ),
        ],
      ],
    })
    expect(result.ok).toBe(true)
  })

  it('should ignore route WETH when request tokenIn is native asset symbol ETH (Trading API / Landing)', () => {
    const result = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 1,
      tokenOutChainId: 1,
      tokenIn: 'ETH',
      tokenOut: '0x98a878b1cd98131b271883b390f68d2c90674665',
      route: [
        [
          v3Hop(
            token({ address: WETH_MAINNET, chainId: 1 }),
            token({ address: USDC_MAINNET, chainId: 1, decimals: '6', symbol: 'USDC' }),
          ),
          v3Hop(
            token({ address: USDC_MAINNET, chainId: 1, decimals: '6', symbol: 'USDC' }),
            token({ address: '0x98a878b1cd98131b271883b390f68d2c90674665', chainId: 1 }),
          ),
        ],
      ],
    })
    expect(result.ok).toBe(true)
    expect(result.issues).toHaveLength(0)
  })

  it('should ignore route WETH when request tokenOut is ETH symbol', () => {
    const result = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 1,
      tokenOutChainId: 1,
      tokenIn: '0x98a878b1cd98131b271883b390f68d2c90674665',
      tokenOut: 'ETH',
      route: [
        [
          v3Hop(
            token({ address: '0x98a878b1cd98131b271883b390f68d2c90674665', chainId: 1 }),
            token({ address: WETH_MAINNET, chainId: 1 }),
          ),
        ],
      ],
    })
    expect(result.ok).toBe(true)
  })

  it('should accept Optimism canonical USDC vs legacy USDC.e on route tokenOut (validateTrade parity)', () => {
    const canonical = INTERFACE_CANONICAL_TOKENS.optimism.usdc
    const legacy = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy
    const result = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x4200000000000000000000000000000000000006',
      tokenOut: canonical,
      route: [
        [
          v3Hop(
            token({ address: '0x4200000000000000000000000000000000000006', chainId: 10 }),
            token({ address: legacy, chainId: 10, decimals: '6', symbol: 'USDC' }),
          ),
        ],
      ],
    })
    expect(result.ok).toBe(true)
    expect(result.issues).toHaveLength(0)
  })
})
