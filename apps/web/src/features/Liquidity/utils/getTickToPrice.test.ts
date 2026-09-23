import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Token } from '@uniswap/sdk-core'
import { USDC_BASE } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import {
  getDisplayPriceFromTick,
  getTickToPrice,
} from '~/features/Liquidity/utils/getTickToPrice'

describe('getDisplayPriceFromTick', () => {
  const ethBase = nativeOnChain(UniverseChainId.Base)

  it('should return a price for V3 when base is native ETH (uses wrapped)', () => {
    const price = getDisplayPriceFromTick({
      tick: -200000,
      baseCurrency: ethBase,
      quoteCurrency: USDC_BASE,
      priceInverted: false,
      protocolVersion: ProtocolVersion.V3,
    })
    expect(typeof price).toBe('number')
    expect(Number.isFinite(price)).toBe(true)
  })

  it('should return a price for V3 when quote is native ETH (uses wrapped)', () => {
    const price = getDisplayPriceFromTick({
      tick: -200000,
      baseCurrency: USDC_BASE,
      quoteCurrency: ethBase,
      priceInverted: false,
      protocolVersion: ProtocolVersion.V3,
    })
    expect(typeof price).toBe('number')
    expect(Number.isFinite(price)).toBe(true)
  })

  it('should return undefined for plain objects that look like tokens but lack sortsBefore', () => {
    const fakeToken = {
      isToken: true,
      isNative: false,
      chainId: UniverseChainId.Base,
      address: USDC_BASE.address,
      decimals: 6,
      symbol: 'USDC',
      wrapped: undefined,
    } as unknown as Token

    expect(
      getDisplayPriceFromTick({
        tick: 0,
        baseCurrency: fakeToken,
        quoteCurrency: USDC_BASE,
        priceInverted: false,
        protocolVersion: ProtocolVersion.V3,
      }),
    ).toBeUndefined()
  })
})

describe('getTickToPrice', () => {
  it('should wrap native currency before calling V3 tickToPrice', () => {
    const ethBase = nativeOnChain(UniverseChainId.Base)
    const price = getTickToPrice({
      baseToken: ethBase,
      quoteToken: USDC_BASE,
      tick: -200000,
    })
    expect(price).toBeDefined()
    expect(price?.baseCurrency.isToken).toBe(true)
  })
})
