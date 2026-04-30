import { getAddress } from '@ethersproject/address'
import { Token } from '@uniswap/sdk-core'
import { useGetRangeDisplay } from 'components/Liquidity/hooks'
import { PriceOrdering } from 'components/Liquidity/types'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

const MAINNET = 1
const POLYGON = 137
/** Two arbitrary tokens with equal `tokenRatioPriority` on non-mainnet → descriptor flip false. */
const T0 = new Token(
  POLYGON,
  getAddress('0x0000000000000000000000000000000000000003'),
  18,
  'T0',
  'T0',
)
const T1 = new Token(
  POLYGON,
  getAddress('0x0000000000000000000000000000000000000004'),
  18,
  'T1',
  'T1',
)
const USDC = new Token(
  MAINNET,
  getAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
  6,
  'USDC',
  'USDC',
)
const WETH = new Token(
  MAINNET,
  getAddress('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'),
  18,
  'WETH',
  'WETH',
)

jest.mock('utils/formatNumbers', () => ({
  NumberType: { TokenTx: 'token-tx' },
  useFormatter: () => ({
    formatTickPrice: jest.fn(() => 'locale-formatted'),
  }),
}))

describe('useGetRangeDisplay', () => {
  const orderingEqualPriority: PriceOrdering = {
    base: T0,
    quote: T1,
  }
  const orderingMainnetUsdcWeth: PriceOrdering = {
    base: USDC,
    quote: WETH,
  }

  it('should use NFT-style strings when chain, ticks, and spacing are present', async () => {
    const { result } = await renderHookAndFlush(() =>
      useGetRangeDisplay({
        priceOrdering: orderingEqualPriority,
        tickSpacing: 200,
        tickLower: '0',
        tickUpper: '1000',
        chainId: POLYGON,
        pricesInverted: false,
      }),
    )
    expect(result.current.minPrice).toBe('1.0000')
    expect(result.current.maxPrice).not.toBe('locale-formatted')
    expect(result.current.tokenASymbol).toBe('T1')
    expect(result.current.tokenBSymbol).toBe('T0')
  })

  it('should show MIN/MAX at aligned tick limits', async () => {
    const { result } = await renderHookAndFlush(() =>
      useGetRangeDisplay({
        priceOrdering: orderingMainnetUsdcWeth,
        tickSpacing: 60,
        tickLower: '-887220',
        tickUpper: '887220',
        chainId: MAINNET,
        pricesInverted: false,
      }),
    )
    expect(result.current.minPrice).toBe('MIN')
    expect(result.current.maxPrice).toBe('MAX')
    expect(result.current.isFullRange).toBe(true)
  })

  it('should still use NFT-style strings when chainId is missing (flip falls back to pricesInverted)', async () => {
    const { result } = await renderHookAndFlush(() =>
      useGetRangeDisplay({
        priceOrdering: orderingEqualPriority,
        tickSpacing: 200,
        tickLower: '0',
        tickUpper: '1000',
        pricesInverted: false,
      }),
    )
    expect(result.current.minPrice).toBe('1.0000')
  })

  it('should fall back to locale formatter when tickSpacing is missing', async () => {
    const { result } = await renderHookAndFlush(() =>
      useGetRangeDisplay({
        priceOrdering: orderingEqualPriority,
        tickLower: '0',
        tickUpper: '1000',
        chainId: POLYGON,
        pricesInverted: false,
      }),
    )
    expect(result.current.minPrice).toBe('locale-formatted')
  })
})
