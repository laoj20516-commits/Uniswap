import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId, isUniverseChainId } from 'uniswap/src/features/chains/types'
import {
  CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API,
  canFetchUsdSpotPriceViaTradingApi,
  getSpotPriceStablecoinAmount,
} from 'uniswap/src/features/transactions/hooks/spotPrice'
import { toTradingApiSupportedChainId } from 'uniswap/src/features/transactions/swap/utils/tradingApi'

const UNIVERSE_CHAIN_IDS: UniverseChainId[] = Object.values(UniverseChainId).filter(
  (v): v is UniverseChainId => typeof v === 'number',
)

describe('spotPrice trading API parity (Limit/Swap fiat)', () => {
  it('should expose stablecoin spot amount for every universe chain', () => {
    for (const chainId of UNIVERSE_CHAIN_IDS) {
      const amount = getSpotPriceStablecoinAmount(chainId)
      expect(amount.quotient.toString()).not.toBe('0')
      expect(getChainInfo(chainId).spotPriceStablecoinAmount.currency.equals(amount.currency)).toBe(
        true,
      )
    }
  })

  it('should allow USD spot via Trading API when chain is not in opt-out list', () => {
    const missingTradingApi: UniverseChainId[] = []
    for (const chainId of UNIVERSE_CHAIN_IDS) {
      if (CHAINS_WITHOUT_USD_SPOT_VIA_TRADING_API.has(chainId)) {
        expect(canFetchUsdSpotPriceViaTradingApi(chainId)).toBe(false)
        continue
      }
      if (toTradingApiSupportedChainId(chainId) === undefined) {
        missingTradingApi.push(chainId)
      } else {
        expect(canFetchUsdSpotPriceViaTradingApi(chainId)).toBe(true)
      }
    }
    expect(missingTradingApi).toEqual([])
  })

  it('should treat non-universe chain ids as not quotable', () => {
    expect(canFetchUsdSpotPriceViaTradingApi(99_999)).toBe(false)
    expect(isUniverseChainId(99_999)).toBe(false)
  })
})
