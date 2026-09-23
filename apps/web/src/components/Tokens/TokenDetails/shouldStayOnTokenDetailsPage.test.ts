import { UNI, USDT, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { shouldStayOnTokenDetailsPage } from 'components/Tokens/TokenDetails/shouldStayOnTokenDetailsPage'
import { normalizeCurrencyState } from 'state/swap/currencyState'

const UNI_MAINNET = UNI[UniverseChainId.Mainnet]
const MAINNET_ETH = nativeOnChain(UniverseChainId.Mainnet)
const UNICHAIN_ETH = nativeOnChain(UniverseChainId.Unichain)

describe('shouldStayOnTokenDetailsPage', () => {
  const tdpAddress = UNI_MAINNET.address
  const tdpChainId = UniverseChainId.Mainnet

  it('should stay on page for bridge pair (mainnet ETH in, Unichain ETH out) on UNI TDP', () => {
    expect(
      shouldStayOnTokenDetailsPage({
        tokens: normalizeCurrencyState({ inputCurrency: MAINNET_ETH, outputCurrency: UNICHAIN_ETH }),
        tdpAddress,
        tdpChainId,
        isBridgePair: true,
      }),
    ).toBe(true)
  })

  it('should stay when output is still the TDP token (UNI)', () => {
    expect(
      shouldStayOnTokenDetailsPage({
        tokens: normalizeCurrencyState({ inputCurrency: MAINNET_ETH, outputCurrency: UNI_MAINNET }),
        tdpAddress,
        tdpChainId,
      }),
    ).toBe(true)
  })

  it('should navigate when selecting same-chain USDT as output (erc20 TDP switch)', () => {
    expect(
      shouldStayOnTokenDetailsPage({
        tokens: normalizeCurrencyState({ inputCurrency: MAINNET_ETH, outputCurrency: USDT }),
        tdpAddress,
        tdpChainId,
        isBridgePair: false,
      }),
    ).toBe(false)
  })

  it('should stay when UNI mainnet is resolved as output (TDP token on correct chain)', () => {
    expect(
      shouldStayOnTokenDetailsPage({
        tokens: normalizeCurrencyState({ inputCurrency: MAINNET_ETH, outputCurrency: UNI_MAINNET }),
        tdpAddress,
        tdpChainId,
        isBridgePair: false,
      }),
    ).toBe(true)
    expect(UNI_MAINNET.chainId).toBe(UniverseChainId.Mainnet)
  })

  it('should stay for bridge pair even if currencyState incorrectly matched both sides on destination chain', () => {
    expect(
      shouldStayOnTokenDetailsPage({
        tokens: normalizeCurrencyState({ inputCurrency: UNICHAIN_ETH, outputCurrency: UNICHAIN_ETH }),
        tdpAddress,
        tdpChainId,
        isBridgePair: true,
      }),
    ).toBe(true)
  })
})
