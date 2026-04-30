import { fiatOnRampToCurrency, supportedChainIdFromGQLChain } from 'graphql/data/util'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { USDC, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { FORSupportedToken } from 'uniswap/src/features/fiatOnRamp/types'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { isBackendSupportedChain } from 'uniswap/src/features/chains/utils'

describe('fiatOnRampToCurrency', () => {
  it('should return canonical mainnet USDC when aggregator sends mainnet USDC address with a wrong chainId', () => {
    const forToken: FORSupportedToken = {
      cryptoCurrencyCode: 'USDC',
      displayName: 'USD Coin',
      address: USDC.address,
      cryptoCurrencyChain: 'AVALANCHE',
      chainId: String(UniverseChainId.Avalanche),
      symbol: 'USDC',
    }

    const currency = fiatOnRampToCurrency(forToken)

    expect(currency).toBe(USDC)
    expect(currency?.chainId).toBe(UniverseChainId.Mainnet)
  })

  it('should return native currency when FOR sends chain-native placeholder address (FOR_API_CONTRACT.md §3)', () => {
    const nativeAddr = getNativeAddress(UniverseChainId.Mainnet)
    const forToken: FORSupportedToken = {
      cryptoCurrencyCode: 'ETH',
      displayName: 'Ethereum',
      address: nativeAddr,
      cryptoCurrencyChain: 'ETHEREUM',
      chainId: String(UniverseChainId.Mainnet),
      symbol: 'ETH',
    }

    const currency = fiatOnRampToCurrency(forToken)

    expect(currency).toEqual(nativeOnChain(UniverseChainId.Mainnet))
  })
})

describe('fromGraphQLChain', () => {
  it('should return the corresponding chain ID for supported chains', () => {
    expect(supportedChainIdFromGQLChain(Chain.Ethereum)).toBe(UniverseChainId.Mainnet)

    for (const chain of Object.values(Chain)) {
      if (!isBackendSupportedChain(chain)) {
        continue
      }
      expect(supportedChainIdFromGQLChain(chain)).not.toBe(undefined)
    }
  })

  it('should return undefined for unsupported chains', () => {
    expect(supportedChainIdFromGQLChain(Chain.UnknownChain)).toBe(undefined)

    Object.values(Chain)
      .filter((c) => !isBackendSupportedChain(c))
      .forEach((chain) => {
        expect(supportedChainIdFromGQLChain(chain)).toBe(undefined)
      })
  })

  it('should not crash when a new BE chain is added', () => {
    enum NewChain {
      NewChain = 'NEW_CHAIN',
    }
    const ExpandedChainList = [...Object.values(Chain), NewChain.NewChain as unknown as Chain]

    for (const chain of ExpandedChainList) {
      if (isBackendSupportedChain(chain)) {
        continue
      }
      expect(supportedChainIdFromGQLChain(chain)).toBe(undefined)
    }
  })
})
