import { Token as SearchToken } from '@uniswap/client-search/dist/search/v1/api_pb'
import { NATIVE_TOKEN_PLACEHOLDER } from 'uniswap/src/constants/addresses'
import { searchTokenToCurrencyInfo } from 'uniswap/src/data/rest/searchTokenToCurrencyInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getLogger } from 'utilities/src/logger/logger'

describe(searchTokenToCurrencyInfo, () => {
  it('should resolve NATIVE placeholder without logging invalid address warnings', () => {
    const warnSpy = jest.spyOn(getLogger(), 'warn').mockImplementation(() => {})

    const token = new SearchToken({
      chainId: UniverseChainId.Mainnet,
      address: NATIVE_TOKEN_PLACEHOLDER,
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
    })

    const result = searchTokenToCurrencyInfo(token)

    expect(result?.currency.isNative).toBe(true)
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })

  it('should resolve invalid non-native address to chain native without logging', () => {
    const warnSpy = jest.spyOn(getLogger(), 'warn').mockImplementation(() => {})

    const token = new SearchToken({
      chainId: UniverseChainId.Mainnet,
      address: 'ETH',
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
    })

    const result = searchTokenToCurrencyInfo(token)

    expect(result?.currency.isNative).toBe(true)
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })
})
