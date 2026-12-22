import { Token } from '@uniswap/sdk-core'
import { UNI, USDC_BASE, USDT, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { buildCurrencyInfo } from 'uniswap/src/features/dataApi/utils'
import {
  buildOnCurrencyChangeState,
  currencyFromTradeableAsset,
  findPeerTokenProjectOnChain,
  isInvalidCrossChainTokenProject,
} from 'uniswap/src/features/transactions/swap/form/hooks/useOnSelectCurrency'
import {
  createCurrencyTradeableAsset,
  createNativeCurrencyTradeableAsset,
} from 'uniswap/src/test/fixtures/tradeableAsset'
import { CurrencyField } from 'uniswap/src/types/currency'
import { currencyId } from 'uniswap/src/utils/currencyId'

const UNI_MAINNET = UNI[UniverseChainId.Mainnet]
const MAINNET_ETH = nativeOnChain(UniverseChainId.Mainnet)
const UNICHAIN_ETH = nativeOnChain(UniverseChainId.Unichain)

const mainnetEthAsset = createNativeCurrencyTradeableAsset(UniverseChainId.Mainnet)
const unichainEthAsset = createNativeCurrencyTradeableAsset(UniverseChainId.Unichain)

describe('useOnSelectCurrency peer token resolution', () => {
  it('should reject mainnet USDT address presented on Base chainId from TokenProjects', () => {
    const phantomBaseUsdt = new Token(UniverseChainId.Base, USDT.address, 6, 'USDT', 'Tether USD')
    expect(isInvalidCrossChainTokenProject(phantomBaseUsdt)).toBe(true)
  })

  it('should allow canonical Base USDC on Base', () => {
    expect(isInvalidCrossChainTokenProject(USDC_BASE)).toBe(false)
  })

  it('should allow mainnet USDT on mainnet', () => {
    expect(isInvalidCrossChainTokenProject(USDT)).toBe(false)
  })

  it('should not pick phantom mainnet-address USDT when resolving peer on Base', () => {
    const phantom = buildCurrencyInfo({
      currency: new Token(UniverseChainId.Base, USDT.address, 6, 'USDT', 'Tether USD'),
      currencyId: currencyId(
        new Token(UniverseChainId.Base, USDT.address, 6, 'USDT', 'Tether USD'),
      ),
      logoUrl: null,
    })
    const canonical = buildCurrencyInfo({
      currency: USDC_BASE,
      currencyId: currencyId(USDC_BASE),
      logoUrl: null,
    })

    expect(
      findPeerTokenProjectOnChain([phantom, canonical], UniverseChainId.Base)?.currency.equals(
        USDC_BASE,
      ),
    ).toBe(true)
    expect(findPeerTokenProjectOnChain([phantom], UniverseChainId.Base)).toBeUndefined()
  })
})

describe('buildOnCurrencyChangeState (WEB-6230)', () => {
  const uniAsset = createCurrencyTradeableAsset(UNI_MAINNET)

  it('should keep mainnet ETH as input when selecting Unichain ETH output on UNI TDP (bridge pair)', () => {
    const uniProjects = [
      buildCurrencyInfo({
        currency: UNI_MAINNET,
        currencyId: currencyId(UNI_MAINNET),
        logoUrl: null,
      }),
    ]

    const currencyState = buildOnCurrencyChangeState({
      field: CurrencyField.OUTPUT,
      selectedCurrency: UNICHAIN_ETH,
      newState: { output: unichainEthAsset },
      otherFieldTradeableAsset: mainnetEthAsset,
      inputTokenProjects: [
        buildCurrencyInfo({
          currency: MAINNET_ETH,
          currencyId: currencyId(MAINNET_ETH),
          logoUrl: null,
        }),
      ],
      outputTokenProjects: uniProjects,
    })

    expect(currencyState.inputCurrency?.equals(MAINNET_ETH)).toBe(true)
    expect(currencyState.outputCurrency?.equals(UNICHAIN_ETH)).toBe(true)
    expect(currencyState.inputCurrency?.chainId).toBe(UniverseChainId.Mainnet)
    expect(currencyState.outputCurrency?.chainId).toBe(UniverseChainId.Unichain)
  })

  it('should not resolve the other field on the newly selected token chain (old WEB-6230 bug)', () => {
    const inputProjectsWithUnichainPeer = [
      buildCurrencyInfo({
        currency: MAINNET_ETH,
        currencyId: currencyId(MAINNET_ETH),
        logoUrl: null,
      }),
      buildCurrencyInfo({
        currency: UNICHAIN_ETH,
        currencyId: currencyId(UNICHAIN_ETH),
        logoUrl: null,
      }),
    ]

    const buggyOtherCurrency = findPeerTokenProjectOnChain(
      inputProjectsWithUnichainPeer,
      UniverseChainId.Unichain,
    )?.currency

    expect(buggyOtherCurrency?.equals(UNICHAIN_ETH)).toBe(true)

    const currencyState = buildOnCurrencyChangeState({
      field: CurrencyField.OUTPUT,
      selectedCurrency: UNICHAIN_ETH,
      newState: { output: unichainEthAsset },
      otherFieldTradeableAsset: mainnetEthAsset,
      inputTokenProjects: inputProjectsWithUnichainPeer,
      outputTokenProjects: [],
    })

    expect(currencyState.inputCurrency?.equals(MAINNET_ETH)).toBe(true)
    expect(currencyState.inputCurrency?.equals(UNICHAIN_ETH)).toBe(false)
  })

  it('should resolve same-chain USDT output with mainnet ETH input for erc20 TDP navigation', () => {
    const currencyState = buildOnCurrencyChangeState({
      field: CurrencyField.OUTPUT,
      selectedCurrency: USDT,
      newState: { output: createCurrencyTradeableAsset(USDT) },
      otherFieldTradeableAsset: mainnetEthAsset,
      inputTokenProjects: [
        buildCurrencyInfo({
          currency: MAINNET_ETH,
          currencyId: currencyId(MAINNET_ETH),
          logoUrl: null,
        }),
      ],
      outputTokenProjects: [],
    })

    expect(currencyState.inputCurrency?.equals(MAINNET_ETH)).toBe(true)
    expect(currencyState.outputCurrency?.equals(USDT)).toBe(true)
  })

  it('should keep mainnet UNI as output when selecting USDT input on UNI TDP without TokenProjects', () => {
    const currencyState = buildOnCurrencyChangeState({
      field: CurrencyField.INPUT,
      selectedCurrency: USDT,
      newState: { input: createCurrencyTradeableAsset(USDT) },
      otherFieldTradeableAsset: uniAsset,
      inputTokenProjects: [],
      outputTokenProjects: [],
    })

    expect(currencyState.inputCurrency?.equals(USDT)).toBe(true)
    expect(currencyState.outputCurrency?.equals(UNI_MAINNET)).toBe(true)
    expect(currencyState.outputCurrency?.chainId).toBe(UniverseChainId.Mainnet)
  })

  it('should prefer newState other-field asset after same-token swap-order flip', () => {
    const usdtAsset = createCurrencyTradeableAsset(USDT)

    const currencyState = buildOnCurrencyChangeState({
      field: CurrencyField.INPUT,
      selectedCurrency: USDT,
      newState: {
        input: usdtAsset,
        output: mainnetEthAsset,
      },
      otherFieldTradeableAsset: uniAsset,
      inputTokenProjects: [],
      outputTokenProjects: [
        buildCurrencyInfo({
          currency: UNI_MAINNET,
          currencyId: currencyId(UNI_MAINNET),
          logoUrl: null,
        }),
      ],
    })

    expect(currencyState.inputCurrency?.equals(USDT)).toBe(true)
    expect(currencyState.outputCurrency?.equals(MAINNET_ETH)).toBe(true)
  })
})

describe('currencyFromTradeableAsset', () => {
  it('should resolve native mainnet ETH from tradeable asset', () => {
    expect(
      currencyFromTradeableAsset(mainnetEthAsset)?.equals(nativeOnChain(UniverseChainId.Mainnet)),
    ).toBe(true)
  })

  it('should resolve canonical Base USDC from tradeable asset', () => {
    const asset = createCurrencyTradeableAsset(USDC_BASE)
    expect(currencyFromTradeableAsset(asset)?.equals(USDC_BASE)).toBe(true)
  })

  it('should resolve mainnet UNI without TokenProjects (not in COMMON_BASES)', () => {
    const uniAsset = createCurrencyTradeableAsset(UNI_MAINNET)
    expect(currencyFromTradeableAsset(uniAsset)?.equals(UNI_MAINNET)).toBe(true)
    expect(currencyFromTradeableAsset(uniAsset, [])?.chainId).toBe(UniverseChainId.Mainnet)
  })
})
