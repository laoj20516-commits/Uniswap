import { meldSupportedCurrencyToCurrencyInfo } from 'graphql/data/types'
import { getCommonBasesForChain } from 'uniswap/src/constants/routing'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FORSupportedToken } from 'uniswap/src/features/fiatOnRamp/types'

describe('meldSupportedCurrencyToCurrencyInfo', () => {
  it('does not use bare FOR symbol as logoUrl when common base has a valid logo', () => {
    const forEth: FORSupportedToken = {
      cryptoCurrencyCode: 'ETH',
      displayName: 'Ethereum',
      address: '',
      cryptoCurrencyChain: 'ETHEREUM',
      chainId: '1',
      symbol: 'ETH',
    }

    const info = meldSupportedCurrencyToCurrencyInfo(forEth)
    const commonEth = getCommonBasesForChain(UniverseChainId.Mainnet)?.find(
      (base) => base.currency.isNative,
    )

    expect(info?.logoUrl).toBe(commonEth?.logoUrl)
    expect(info?.logoUrl).not.toBe('ETH')
  })
})
