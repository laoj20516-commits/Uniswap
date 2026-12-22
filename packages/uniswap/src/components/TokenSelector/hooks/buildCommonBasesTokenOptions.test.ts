import { Token } from '@uniswap/sdk-core'
import { buildCommonBasesTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/buildCommonBasesTokenOptions'
import { USDC_MAINNET, USDT, WBTC, WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures/wallet/currencies'

function currencyInfoFor(token: Token): CurrencyInfo {
  return {
    currency: token,
    currencyId: `${token.chainId}-${token.isNative ? 'native' : token.address}`,
    logoUrl: null,
    safetyInfo: benignSafetyInfo,
  }
}

describe('buildCommonBasesTokenOptions', () => {
  it('should keep official mainnet order and cap chain filter', () => {
    const eth = new Token(
      UniverseChainId.Mainnet,
      '0x0000000000000000000000000000000000000000',
      18,
      'ETH',
      'Ether',
    )
    const weth = WRAPPED_NATIVE_CURRENCY[UniverseChainId.Mainnet]!
    const polygonNative = new Token(
      UniverseChainId.Polygon,
      '0x0000000000000000000000000000000000001010',
      18,
      'POL',
      'Pol',
    )

    const options = buildCommonBasesTokenOptions(
      [
        currencyInfoFor(eth),
        currencyInfoFor(polygonNative),
        currencyInfoFor(USDC_MAINNET),
        currencyInfoFor(USDT),
        currencyInfoFor(WBTC),
        currencyInfoFor(weth),
      ],
      UniverseChainId.Mainnet,
      [],
    )

    expect(options?.map((o) => o.currencyInfo.currency.symbol)).toEqual([
      'ETH',
      'USDC',
      'USDT',
      'WBTC',
      'WETH',
    ])
  })

  it('should return undefined when chainFilter is null', () => {
    expect(buildCommonBasesTokenOptions([currencyInfoFor(USDC_MAINNET)], null, [])).toBeUndefined()
  })

  it('should omit Statsig-excluded ERC20 on the matching chain only', () => {
    const eth = new Token(
      UniverseChainId.Mainnet,
      '0x0000000000000000000000000000000000000000',
      18,
      'ETH',
      'Ether',
    )
    const options = buildCommonBasesTokenOptions(
      [currencyInfoFor(eth), currencyInfoFor(USDC_MAINNET), currencyInfoFor(USDT)],
      UniverseChainId.Mainnet,
      [{ chainId: UniverseChainId.Mainnet, address: USDT.address }],
    )

    expect(options?.map((o) => o.currencyInfo.currency.symbol)).toEqual(['ETH', 'USDC'])
  })
})
