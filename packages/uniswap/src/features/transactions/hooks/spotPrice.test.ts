import { Token } from '@uniswap/sdk-core'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import {
  CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API,
  STABLECOIN_AMOUNT_OUT,
  canFetchUsdSpotPriceViaTradingApi,
  getSpotPriceStablecoinAmount,
  isCurrencySpotPriceStablecoin,
} from 'uniswap/src/features/transactions/hooks/spotPrice'

describe('spotPrice helpers', () => {
  it('should align STABLECOIN_AMOUNT_OUT with chainInfo spotPriceStablecoinAmount', () => {
    for (const chainId of Object.values(UniverseChainId).filter(
      (v): v is UniverseChainId => typeof v === 'number',
    )) {
      expect(STABLECOIN_AMOUNT_OUT[chainId].quotient.toString()).toBe(
        getChainInfo(chainId).spotPriceStablecoinAmount.quotient.toString(),
      )
      expect(
        STABLECOIN_AMOUNT_OUT[chainId].currency.equals(
          getSpotPriceStablecoinAmount(chainId).currency,
        ),
      ).toBe(true)
    }
  })

  it('should treat wrapped USDC as spot stablecoin on mainnet', () => {
    expect(isCurrencySpotPriceStablecoin(USDC_MAINNET, USDC_MAINNET)).toBe(true)
  })

  it('should not treat native ETH as spot stablecoin on mainnet', () => {
    const eth = NativeCurrency.onChain(UniverseChainId.Mainnet)
    expect(isCurrencySpotPriceStablecoin(eth, USDC_MAINNET)).toBe(false)
  })

  it('should fall back to currencyId when wrapped comparison is not used', () => {
    const duplicateUsdc = new Token(
      UniverseChainId.Mainnet,
      USDC_MAINNET.address,
      USDC_MAINNET.decimals,
      USDC_MAINNET.symbol,
      USDC_MAINNET.name,
    )
    expect(isCurrencySpotPriceStablecoin(duplicateUsdc, USDC_MAINNET)).toBe(true)
  })

  it('should allow Solana USD spot via Trading API when not in the opt-out set', () => {
    expect(CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API.has(UniverseChainId.Solana)).toBe(false)
    expect(canFetchUsdSpotPriceViaTradingApi(UniverseChainId.Solana)).toBe(true)
    expect(canFetchUsdSpotPriceViaTradingApi(UniverseChainId.Mainnet)).toBe(true)
    expect(canFetchUsdSpotPriceViaTradingApi(99_999)).toBe(false)
  })
})
