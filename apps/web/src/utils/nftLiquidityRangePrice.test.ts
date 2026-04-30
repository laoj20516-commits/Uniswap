import { getAddress } from '@ethersproject/address'
import { Token } from '@uniswap/sdk-core'
import {
  computeDescriptorFlipRatio,
  computeEffectiveNftTickFlipRatio,
  formatLiquidityRangeBoundPriceNft,
  parsePositionTick,
  tokenRatioPriority,
  TokenRatioSortOrder,
} from 'utils/nftLiquidityRangePrice'

const MAINNET_CHAIN = 1
const USDC_MAINNET = new Token(
  MAINNET_CHAIN,
  getAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
  6,
  'USDC',
  'USDC',
)
const WETH_MAINNET = new Token(
  MAINNET_CHAIN,
  getAddress('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'),
  18,
  'WETH',
  'WETH',
)
const RANDOM_A = new Token(
  MAINNET_CHAIN,
  getAddress('0x0000000000000000000000000000000000000001'),
  18,
  'A',
  'A',
)
const RANDOM_B = new Token(
  MAINNET_CHAIN,
  getAddress('0x0000000000000000000000000000000000000002'),
  18,
  'B',
  'B',
)

describe('nftLiquidityRangePrice', () => {
  const wethLower = WETH_MAINNET.address.toLowerCase()

  describe('parsePositionTick', () => {
    it('should parse zero tick', () => {
      expect(parsePositionTick('0')).toBe(0)
    })

    it('should return undefined for empty input', () => {
      expect(parsePositionTick(undefined)).toBeUndefined()
      expect(parsePositionTick('')).toBeUndefined()
    })

    it('should return undefined for non-numeric', () => {
      expect(parsePositionTick('abc')).toBeUndefined()
    })

    it('should truncate toward zero', () => {
      expect(parsePositionTick('-887220.7')).toBe(-887220)
    })
  })

  describe('tokenRatioPriority (parity with NonfungibleTokenPositionDescriptor)', () => {
    it('should treat wrapped native as DENOMINATOR', () => {
      expect(tokenRatioPriority(wethLower, MAINNET_CHAIN, wethLower)).toBe(TokenRatioSortOrder.DENOMINATOR)
    })

    it('should rank USDC above WETH on mainnet', () => {
      expect(tokenRatioPriority(USDC_MAINNET.address.toLowerCase(), MAINNET_CHAIN, wethLower)).toBe(
        TokenRatioSortOrder.NUMERATOR_MOST,
      )
      expect(tokenRatioPriority(wethLower, MAINNET_CHAIN, wethLower)).toBe(TokenRatioSortOrder.DENOMINATOR)
    })

    it('should return 0 for unknown tokens on non-mainnet', () => {
      expect(tokenRatioPriority(USDC_MAINNET.address.toLowerCase(), 137, wethLower)).toBe(0)
    })
  })

  describe('computeDescriptorFlipRatio', () => {
    it('should be true when token0 is USDC and token1 is WETH (USDC outranks WETH)', () => {
      expect(computeDescriptorFlipRatio(USDC_MAINNET, WETH_MAINNET, MAINNET_CHAIN, wethLower)).toBe(true)
    })

    it('should be false when priorities tie (two random tokens, chain 10)', () => {
      expect(computeDescriptorFlipRatio(RANDOM_A, RANDOM_B, 10, wethLower)).toBe(false)
    })
  })

  describe('computeEffectiveNftTickFlipRatio', () => {
    it('should XOR contract flip with pricesInverted', () => {
      expect(
        computeEffectiveNftTickFlipRatio(MAINNET_CHAIN, USDC_MAINNET, WETH_MAINNET, wethLower, false),
      ).toBe(true)
      expect(
        computeEffectiveNftTickFlipRatio(MAINNET_CHAIN, USDC_MAINNET, WETH_MAINNET, wethLower, true),
      ).toBe(false)
    })

    it('should fall back to pricesInverted when chain or tokens missing', () => {
      expect(computeEffectiveNftTickFlipRatio(undefined, USDC_MAINNET, WETH_MAINNET, wethLower, true)).toBe(
        true,
      )
      expect(computeEffectiveNftTickFlipRatio(MAINNET_CHAIN, undefined, WETH_MAINNET, wethLower, true)).toBe(
        true,
      )
      expect(computeEffectiveNftTickFlipRatio(MAINNET_CHAIN, USDC_MAINNET, WETH_MAINNET, '', false)).toBe(false)
    })
  })

  describe('formatLiquidityRangeBoundPriceNft', () => {
    it('should format tick 0 at spacing 200 with explicit effective flip', () => {
      expect(
        formatLiquidityRangeBoundPriceNft({
          tick: 0,
          tickSpacing: 200,
          base: RANDOM_A,
          quote: RANDOM_B,
          effectiveTickFlipRatio: false,
        }),
      ).toBe('1.0000')
    })
  })
})
