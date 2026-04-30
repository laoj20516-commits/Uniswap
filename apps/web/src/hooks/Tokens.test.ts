import { Token } from '@uniswap/sdk-core'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { useCurrencyInfo } from 'hooks/Tokens'
import { TEST_TOKEN_1 } from 'test-utils/constants'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { DAI } from 'uniswap/src/constants/tokens'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { useCurrencyInfo as useUniswapCurrencyInfo } from 'uniswap/src/features/tokens/useCurrencyInfo'

jest.mock('uniswap/src/features/tokens/useCurrencyInfo', () => ({
  useCurrencyInfo: jest.fn(),
}))

describe('useCurrencyInfo', () => {
  it('returns undefined if no address is provided', async () => {
    const { result } = await renderHookAndFlush(() => useCurrencyInfo(undefined, UniverseChainId.Mainnet))

    expect(result.current).toBeUndefined()
  })

  it('returns undefined if skip is true and no common base is found', async () => {
    const { result } = await renderHookAndFlush(() =>
      useCurrencyInfo(TEST_TOKEN_1.address, UniverseChainId.Mainnet, true),
    )

    expect(result.current).toBeUndefined()
  })

  describe('ERC20', () => {
    it('calls useUniswapCurrencyInfo with the correct arguments', async () => {
      await renderHookAndFlush(() => useCurrencyInfo(DAI.address, UniverseChainId.Mainnet))

      expect(useUniswapCurrencyInfo).toHaveBeenCalledWith(
        `${UniverseChainId.Mainnet}-${DAI.address}`,
        {
          skip: undefined,
        },
      )
    })

    it('calls useUniswapCurrencyInfo with the correct arguments when Currency is provided', async () => {
      const currency = new Token(UniverseChainId.Mainnet, DAI.address, 18, DAI.symbol, DAI.name)
      await renderHookAndFlush(() => useCurrencyInfo(currency))

      expect(useUniswapCurrencyInfo).toHaveBeenCalledWith(
        `${UniverseChainId.Mainnet}-${DAI.address}`,
        {
          skip: undefined,
        },
      )
    })
  })

  describe(`${NATIVE_CHAIN_ID}`, () => {
    it('calls useUniswapCurrencyInfo with the correct arguments', async () => {
      await renderHookAndFlush(() => useCurrencyInfo('ETH', UniverseChainId.Mainnet))

      expect(useUniswapCurrencyInfo).toHaveBeenCalledWith(
        `${UniverseChainId.Mainnet}-${
          getChainInfo(UniverseChainId.Mainnet).nativeCurrency.address
        }`,
        { skip: undefined },
      )
    })

    it('calls useUniswapCurrencyInfo with the correct arguments when no address is provided', async () => {
      await renderHookAndFlush(() => useCurrencyInfo(undefined, UniverseChainId.Mainnet))

      expect(useUniswapCurrencyInfo).toHaveBeenCalledWith(
        `${UniverseChainId.Mainnet}-${
          getChainInfo(UniverseChainId.Mainnet).nativeCurrency.address
        }`,
        { skip: undefined },
      )
    })

    it('calls useUniswapCurrencyInfo with the correct arguments when Currency is provided', async () => {
      const currency = NativeCurrency.onChain(UniverseChainId.Mainnet)
      await renderHookAndFlush(() => useCurrencyInfo(currency))

      expect(useUniswapCurrencyInfo).toHaveBeenCalledWith(
        `${UniverseChainId.Mainnet}-${
          getChainInfo(UniverseChainId.Mainnet).nativeCurrency.address
        }`,
        { skip: undefined },
      )
    })
  })
})
