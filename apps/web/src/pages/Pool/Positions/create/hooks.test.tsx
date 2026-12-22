import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { CurrencyAmount } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool as V3Pool, TICK_SPACINGS } from '@laotl5342/v3-sdk'
import JSBI from 'jsbi'
import { DepositState } from 'components/Liquidity/types'
import { PoolState } from 'hooks/usePools'
import { PairState } from 'hooks/useV2Pairs'
import {
  useDerivedDepositInfo,
  useDerivedPositionInfo,
  useDerivedPriceRangeInfo,
  useDepositInfo,
  useInitialPoolInputs,
  useTokenBalanceWithBuffer,
} from 'pages/Pool/Positions/create/hooks'
import {
  CreateV2PositionInfo,
  CreateV3PositionInfo,
  CreateV4PositionInfo,
  DEFAULT_POSITION_STATE,
  PositionState,
  PriceRangeState,
} from 'pages/Pool/Positions/create/types'
import {
  getV2PriceRangeInfo,
  getV3PriceRangeInfo,
  getV4PriceRangeInfo,
} from 'pages/Pool/Positions/create/utils'
import { renderHook } from 'test-utils/renderHookUnit'
import {
  createMockCreatePositionContextWithDerivedInfo,
} from 'test-utils/createPositionContextTestDoubles'
import {
  createMockGetPoolsByTokensEmpty,
  createMockGetPoolsByTokensSuccess,
} from 'test-utils/getPoolsByTokensQueryTestDoubles'
import { createMockUrlContext } from 'test-utils/urlContextTestDoubles'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import { PositionField } from 'types/position'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { WRAPPED_NATIVE_CURRENCY, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { applyNativeTokenPercentageBuffer } from 'uniswap/src/features/gas/utils'
import { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'
import { useIsPoolOutOfSync } from 'hooks/useIsPoolOutOfSync'
import { usePool } from 'hooks/usePools'
import { useV2Pair } from 'hooks/useV2Pairs'
import { useDefaultInitialPrice } from 'pages/Pool/Positions/create/hooks/useDefaultInitialPrice'
import { useAccount } from 'hooks/useAccount'
import { useOnChainCurrencyBalance } from 'uniswap/src/features/portfolio/api'
import { useMaxAmountSpend } from 'uniswap/src/features/gas/useMaxAmountSpend'
import { useUSDCValue } from 'uniswap/src/features/transactions/hooks/useUSDCPrice'
import { useNativeTokenPercentageBufferExperiment } from 'pages/Pool/Positions/create/hooks/useNativeTokenPercentageBufferExperiment'
import { useCurrency } from 'hooks/Tokens'
import { useUrlContext } from 'uniswap/src/contexts/UrlContext'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { useSupportedChainId } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import {
  useCreatePositionContext,
  usePriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import { DAI, ETH, WETH } from 'uniswap/src/test/fixtures'

const refetchPoolDataRest = jest.fn()

const v3Pool = new V3Pool(
  WETH,
  DAI,
  FeeAmount.MEDIUM,
  '1414156315058840454248304742',
  '140124537305748886800195',
  -80521,
)

const mockV2Pair = new Pair(
  CurrencyAmount.fromRawAmount(WETH, JSBI.BigInt('1000000000000000000')),
  CurrencyAmount.fromRawAmount(DAI, JSBI.BigInt('2000000000')),
)

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}))

jest.mock('state/multichain/useMultichainContext', () => ({
  useMultichainContext: () => ({ chainId: UniverseChainId.Mainnet }),
}))

jest.mock('uniswap/src/data/rest/getPools', () => ({
  useGetPoolsByTokens: jest.fn(),
}))

jest.mock('hooks/useV2Pairs', () => ({
  ...jest.requireActual<typeof import('hooks/useV2Pairs')>('hooks/useV2Pairs'),
  useV2Pair: jest.fn(),
}))

jest.mock('hooks/usePools', () => ({
  ...jest.requireActual<typeof import('hooks/usePools')>('hooks/usePools'),
  usePool: jest.fn(),
}))

jest.mock('hooks/useIsPoolOutOfSync', () => ({
  useIsPoolOutOfSync: jest.fn(),
}))

jest.mock('pages/Pool/Positions/create/hooks/useDefaultInitialPrice', () => ({
  useDefaultInitialPrice: jest.fn(() => ({ price: undefined, isLoading: false })),
}))

jest.mock('pages/Pool/Positions/create/CreatePositionContext', () => ({
  useCreatePositionContext: jest.fn(),
  usePriceRangeContext: jest.fn(),
}))

jest.mock('pages/Pool/Positions/create/utils', () => ({
  ...jest.requireActual<typeof import('pages/Pool/Positions/create/utils')>(
    'pages/Pool/Positions/create/utils',
  ),
  getV2PriceRangeInfo: jest.fn(),
  getV3PriceRangeInfo: jest.fn(),
  getV4PriceRangeInfo: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('uniswap/src/features/portfolio/api', () => ({
  useOnChainCurrencyBalance: jest.fn(),
}))

jest.mock('uniswap/src/features/gas/useMaxAmountSpend', () => ({
  useMaxAmountSpend: jest.fn(),
}))

jest.mock('uniswap/src/features/transactions/hooks/useUSDCPrice', () => ({
  useUSDCValue: jest.fn(),
}))

jest.mock('pages/Pool/Positions/create/hooks/useNativeTokenPercentageBufferExperiment', () => ({
  useNativeTokenPercentageBufferExperiment: jest.fn(),
}))

jest.mock('uniswap/src/contexts/UrlContext', () => ({
  useUrlContext: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useSupportedChainId', () => ({
  useSupportedChainId: jest.fn(),
}))

jest.mock('hooks/Tokens', () => ({
  ...jest.requireActual<typeof import('hooks/Tokens')>('hooks/Tokens'),
  useCurrency: jest.fn(),
}))

const useGetPoolsByTokensMock = jest.mocked(useGetPoolsByTokens)
const useV2PairMock = jest.mocked(useV2Pair)
const usePoolMock = jest.mocked(usePool)
const useIsPoolOutOfSyncMock = jest.mocked(useIsPoolOutOfSync)
const useDefaultInitialPriceMock = jest.mocked(useDefaultInitialPrice)
const useCreatePositionContextMock = jest.mocked(useCreatePositionContext)
const usePriceRangeContextMock = jest.mocked(usePriceRangeContext)
const getV2PriceRangeInfoMock = jest.mocked(getV2PriceRangeInfo)
const getV3PriceRangeInfoMock = jest.mocked(getV3PriceRangeInfo)
const getV4PriceRangeInfoMock = jest.mocked(getV4PriceRangeInfo)
const useAccountMock = jest.mocked(useAccount)
const useOnChainCurrencyBalanceMock = jest.mocked(useOnChainCurrencyBalance)
const useMaxAmountSpendMock = jest.mocked(useMaxAmountSpend)
const useUSDCValueMock = jest.mocked(useUSDCValue)
const useNativeTokenPercentageBufferExperimentMock = jest.mocked(
  useNativeTokenPercentageBufferExperiment,
)
const useUrlContextMock = jest.mocked(useUrlContext)
const useEnabledChainsMock = jest.mocked(useEnabledChains)
const useSupportedChainIdMock = jest.mocked(useSupportedChainId)
const useCurrencyMock = jest.mocked(useCurrency)

function basePositionState(overrides: Partial<PositionState> = {}): PositionState {
  return {
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V3,
    currencyInputs: {
      [PositionField.TOKEN0]: WETH,
      [PositionField.TOKEN1]: DAI,
    },
    fee: { feeAmount: FeeAmount.MEDIUM, tickSpacing: TICK_SPACINGS[FeeAmount.MEDIUM] },
    ...overrides,
  }
}

function setupDefaultPoolMocks(): void {
  useGetPoolsByTokensMock.mockReturnValue(
    createMockGetPoolsByTokensSuccess(
      [{ poolId: '0xpool', protocolVersion: ProtocolVersion.V3 }],
      refetchPoolDataRest,
    ),
  )
  useV2PairMock.mockReturnValue([PairState.EXISTS, mockV2Pair])
  usePoolMock.mockReturnValue([PoolState.EXISTS, v3Pool])
  useIsPoolOutOfSyncMock.mockReturnValue(false)
  useDefaultInitialPriceMock.mockReturnValue({ price: undefined, isLoading: false })
}

describe('useTokenBalanceWithBuffer', () => {
  it('should return undefined when balance is undefined', () => {
    const { result } = renderHook(() => useTokenBalanceWithBuffer(undefined, 10))
    expect(result.current).toBeUndefined()
  })

  it('should apply native token percentage buffer to balance', () => {
    const balance = CurrencyAmount.fromRawAmount(ETH, JSBI.BigInt('1000000000000000000'))
    const { result } = renderHook(() => useTokenBalanceWithBuffer(balance, 10))
    expect(result.current).toEqual(applyNativeTokenPercentageBuffer(balance, 10))
  })
})

describe('useDerivedPositionInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupDefaultPoolMocks()
    useAccountMock.mockReturnValue(createMockAppAccountDisconnected())
  })

  it('should return V4-shaped defaults when protocol is UNSPECIFIED', () => {
    const { result } = renderHook(() =>
      useDerivedPositionInfo(
        basePositionState({ protocolVersion: ProtocolVersion.UNSPECIFIED, currencyInputs: {} }),
      ),
    )

    expect(result.current.protocolVersion).toBe(ProtocolVersion.V4)
    expect(result.current.isPoolOutOfSync).toBe(false)
    expect(result.current.refetchPoolData()).toBeUndefined()
    expect(useGetPoolsByTokensMock).toHaveBeenCalledWith(expect.anything(), false)
  })

  it('should expose V3 pool, poolId, and out-of-sync flag', () => {
    useIsPoolOutOfSyncMock.mockReturnValue(true)

    const { result } = renderHook(() => useDerivedPositionInfo(basePositionState()))

    const info = result.current as CreateV3PositionInfo
    expect(info.protocolVersion).toBe(ProtocolVersion.V3)
    expect(info.pool).toBe(v3Pool)
    expect(info.poolId).toBe('0xpool')
    expect(info.isPoolOutOfSync).toBe(true)
    expect(useIsPoolOutOfSyncMock).toHaveBeenCalledWith(v3Pool.token0Price)
  })

  it('should set creatingPoolOrPair when V3 pool does not exist on-chain', () => {
    usePoolMock.mockReturnValue([PoolState.NOT_EXISTS, null])

    const { result } = renderHook(() => useDerivedPositionInfo(basePositionState()))

    expect((result.current as CreateV3PositionInfo).creatingPoolOrPair).toBe(true)
  })

  it('should refetch REST pool data when refetchPoolData is called', () => {
    const { result } = renderHook(() => useDerivedPositionInfo(basePositionState()))

    result.current.refetchPoolData()

    expect(refetchPoolDataRest).toHaveBeenCalledTimes(1)
  })

  it('should refetch REST pool data for V2 positions', () => {
    const { result } = renderHook(() =>
      useDerivedPositionInfo(basePositionState({ protocolVersion: ProtocolVersion.V2 })),
    )

    const info = result.current as CreateV2PositionInfo
    expect(info.protocolVersion).toBe(ProtocolVersion.V2)
    expect(info.pair).toBe(mockV2Pair)

    result.current.refetchPoolData()

    expect(refetchPoolDataRest).toHaveBeenCalledTimes(1)
  })

  it('should set creatingPoolOrPair when V2 pair does not exist', () => {
    useV2PairMock.mockReturnValue([PairState.NOT_EXISTS, null])

    const { result } = renderHook(() =>
      useDerivedPositionInfo(basePositionState({ protocolVersion: ProtocolVersion.V2 })),
    )

    expect((result.current as CreateV2PositionInfo).creatingPoolOrPair).toBe(true)
  })

  it('should refetch only REST for V4 and mark empty pool list as creating', () => {
    useGetPoolsByTokensMock.mockReturnValue(
      createMockGetPoolsByTokensEmpty(refetchPoolDataRest),
    )
    usePoolMock.mockReturnValue([PoolState.NOT_EXISTS, null])

    const { result } = renderHook(() =>
      useDerivedPositionInfo(basePositionState({ protocolVersion: ProtocolVersion.V4 })),
    )

    const info = result.current as CreateV4PositionInfo
    expect(info.protocolVersion).toBe(ProtocolVersion.V4)
    expect(info.creatingPoolOrPair).toBe(true)

    result.current.refetchPoolData()

    expect(refetchPoolDataRest).toHaveBeenCalledTimes(1)
  })

  it('should disable pools REST query when currency inputs are invalid', () => {
    renderHook(() =>
      useDerivedPositionInfo(
        basePositionState({
          currencyInputs: { [PositionField.TOKEN0]: WETH },
        }),
      ),
    )

    expect(useGetPoolsByTokensMock).toHaveBeenCalledWith(expect.anything(), false)
  })
})

describe('useDerivedPriceRangeInfo', () => {
  const priceRangeState: PriceRangeState = {
    fullRange: true,
    priceInverted: false,
    initialPrice: '1000',
  }

  beforeEach(() => {
    jest.clearAllMocks()
    getV2PriceRangeInfoMock.mockReturnValue({ protocolVersion: ProtocolVersion.V2 } as ReturnType<
      typeof getV2PriceRangeInfo
    >)
    getV3PriceRangeInfoMock.mockReturnValue({ protocolVersion: ProtocolVersion.V3 } as ReturnType<
      typeof getV3PriceRangeInfo
    >)
    getV4PriceRangeInfoMock.mockReturnValue({ protocolVersion: ProtocolVersion.V4 } as ReturnType<
      typeof getV4PriceRangeInfo
    >)
  })

  it('should delegate to getV3PriceRangeInfo for V3 positions', () => {
    const positionState = basePositionState()
    const derivedPositionInfo: CreateV3PositionInfo = {
      protocolVersion: ProtocolVersion.V3,
      currencies: [WETH, DAI],
      pool: v3Pool,
      isPoolOutOfSync: false,
      refetchPoolData: jest.fn(),
    }
    useCreatePositionContextMock.mockReturnValue({
      positionState,
      derivedPositionInfo,
    } as ReturnType<typeof useCreatePositionContext>)
    usePriceRangeContextMock.mockReturnValue({
      priceRangeState,
    } as ReturnType<typeof usePriceRangeContext>)

    const { result } = renderHook(() => useDerivedPriceRangeInfo(priceRangeState))

    expect(getV3PriceRangeInfoMock).toHaveBeenCalledWith({
      state: priceRangeState,
      positionState,
      derivedPositionInfo,
    })
    expect(result.current).toEqual({ protocolVersion: ProtocolVersion.V3 })
  })

  it('should delegate to getV2PriceRangeInfo for V2 positions', () => {
    const positionState = basePositionState({ protocolVersion: ProtocolVersion.V2 })
    const derivedPositionInfo: CreateV2PositionInfo = {
      protocolVersion: ProtocolVersion.V2,
      currencies: [WETH, DAI],
      pair: mockV2Pair,
      isPoolOutOfSync: false,
      refetchPoolData: jest.fn(),
    }
    useCreatePositionContextMock.mockReturnValue({
      positionState,
      derivedPositionInfo,
    } as ReturnType<typeof useCreatePositionContext>)
    usePriceRangeContextMock.mockReturnValue({
      priceRangeState,
    } as ReturnType<typeof usePriceRangeContext>)

    const { result } = renderHook(() => useDerivedPriceRangeInfo(priceRangeState))

    expect(getV2PriceRangeInfoMock).toHaveBeenCalledWith({
      state: priceRangeState,
      derivedPositionInfo,
    })
    expect(result.current).toEqual({ protocolVersion: ProtocolVersion.V2 })
  })

  it('should delegate to getV4PriceRangeInfo for V4 positions', () => {
    const positionState = basePositionState({ protocolVersion: ProtocolVersion.V4 })
    const derivedPositionInfo: CreateV4PositionInfo = {
      protocolVersion: ProtocolVersion.V4,
      currencies: [WETH, DAI],
      isPoolOutOfSync: false,
      refetchPoolData: jest.fn(),
    }
    useCreatePositionContextMock.mockReturnValue({
      positionState,
      derivedPositionInfo,
    } as ReturnType<typeof useCreatePositionContext>)
    usePriceRangeContextMock.mockReturnValue({
      priceRangeState,
    } as ReturnType<typeof usePriceRangeContext>)

    const { result } = renderHook(() => useDerivedPriceRangeInfo(priceRangeState))

    expect(getV4PriceRangeInfoMock).toHaveBeenCalledWith({
      state: priceRangeState,
      positionState,
      derivedPositionInfo,
    })
    expect(result.current).toEqual({ protocolVersion: ProtocolVersion.V4 })
  })
})

describe('useDepositInfo', () => {
  const oneEth = CurrencyAmount.fromRawAmount(ETH, JSBI.BigInt('1000000000000000000'))
  const depositState: DepositState = {
    exactField: PositionField.TOKEN0,
    exactAmounts: {
      [PositionField.TOKEN0]: '1',
      [PositionField.TOKEN1]: '',
    },
  }

  beforeEach(() => {
    jest.clearAllMocks()
    useAccountMock.mockReturnValue(createMockAppAccountDisconnected())
    useNativeTokenPercentageBufferExperimentMock.mockReturnValue(0)
    useOnChainCurrencyBalanceMock.mockReturnValue({
      balance: oneEth,
      isLoading: false,
      error: undefined,
    })
    useMaxAmountSpendMock.mockReturnValue(oneEth)
    useUSDCValueMock.mockReturnValue(null)
  })

  it('should return connect wallet error when disconnected', () => {
    const { result } = renderHook(() =>
      useDepositInfo({
        protocolVersion: ProtocolVersion.V3,
        pool: v3Pool,
        token0: WETH,
        token1: DAI,
        exactField: PositionField.TOKEN0,
        exactAmounts: depositState.exactAmounts,
        tickLower: -887220,
        tickUpper: 887220,
      }),
    )

    expect(result.current.error).toBe('common.connectWallet.button')
  })

  it('should return no amount error when parsed amounts are missing', () => {
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )

    const { result } = renderHook(() =>
      useDepositInfo({
        protocolVersion: ProtocolVersion.V3,
        pool: v3Pool,
        token0: WETH,
        token1: DAI,
        exactField: PositionField.TOKEN0,
        exactAmounts: { [PositionField.TOKEN0]: '', [PositionField.TOKEN1]: '' },
        tickLower: -887220,
        tickUpper: 887220,
      }),
    )

    expect(result.current.error).toBe('common.noAmount.error')
  })

  it('should return zero dependent amount when skipDependentAmount is true', () => {
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )

    const { result } = renderHook(() =>
      useDepositInfo({
        protocolVersion: ProtocolVersion.V3,
        pool: v3Pool,
        token0: WETH,
        token1: DAI,
        exactField: PositionField.TOKEN0,
        exactAmounts: depositState.exactAmounts,
        tickLower: -887220,
        tickUpper: 887220,
        skipDependentAmount: true,
      }),
    )

    expect(result.current.currencyAmounts?.[PositionField.TOKEN1]?.quotient.toString()).toBe('0')
    expect(result.current.error).toBeUndefined()
  })

  it('should surface insufficient balance for token0', () => {
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    useMaxAmountSpendMock.mockReturnValue(CurrencyAmount.fromRawAmount(ETH, JSBI.BigInt('1')))

    const { result } = renderHook(() =>
      useDepositInfo({
        protocolVersion: ProtocolVersion.V3,
        pool: v3Pool,
        token0: WETH,
        token1: DAI,
        exactField: PositionField.TOKEN0,
        exactAmounts: depositState.exactAmounts,
        tickLower: -887220,
        tickUpper: 887220,
      }),
    )

    expect(result.current.error).toBeTruthy()
  })
})

describe('useDerivedDepositInfo', () => {
  const depositState: DepositState = {
    exactField: PositionField.TOKEN0,
    exactAmounts: { [PositionField.TOKEN0]: '1' },
  }

  beforeEach(() => {
    jest.clearAllMocks()
    setupDefaultPoolMocks()
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    useNativeTokenPercentageBufferExperimentMock.mockReturnValue(0)
    useOnChainCurrencyBalanceMock.mockReturnValue({
      balance: CurrencyAmount.fromRawAmount(WETH, JSBI.BigInt('10000000000000000000')),
      isLoading: false,
      error: undefined,
    })
    useMaxAmountSpendMock.mockReturnValue(
      CurrencyAmount.fromRawAmount(WETH, JSBI.BigInt('10000000000000000000')),
    )
    useUSDCValueMock.mockReturnValue(null)
    getV3PriceRangeInfoMock.mockReturnValue({
      protocolVersion: ProtocolVersion.V3,
      ticks: [-887220, 887220],
      invalidRange: false,
      outOfRange: true,
      deposit0Disabled: false,
      deposit1Disabled: true,
    } as ReturnType<typeof getV3PriceRangeInfo>)
    useCreatePositionContextMock.mockReturnValue(
      createMockCreatePositionContextWithDerivedInfo({
        protocolVersion: ProtocolVersion.V3,
        currencies: [WETH, DAI],
        pool: v3Pool,
        isPoolOutOfSync: false,
        refetchPoolData: jest.fn(),
      } satisfies CreateV3PositionInfo),
    )
    usePriceRangeContextMock.mockReturnValue({
      derivedPriceRangeInfo: getV3PriceRangeInfoMock.mock.results[0]?.value ?? {
        protocolVersion: ProtocolVersion.V3,
        ticks: [-887220, 887220],
        invalidRange: false,
        outOfRange: true,
        deposit0Disabled: false,
        deposit1Disabled: true,
      },
    } as ReturnType<typeof usePriceRangeContext>)
  })

  it('should skip dependent amount when range is out of range', () => {
    const derivedPriceRangeInfo = {
      protocolVersion: ProtocolVersion.V3,
      ticks: [-887220, 887220] as [number, number],
      invalidRange: false,
      outOfRange: true,
      deposit0Disabled: false,
      deposit1Disabled: true,
    }
    getV3PriceRangeInfoMock.mockReturnValue(
      derivedPriceRangeInfo as ReturnType<typeof getV3PriceRangeInfo>,
    )
    usePriceRangeContextMock.mockReturnValue({
      derivedPriceRangeInfo,
    } as ReturnType<typeof usePriceRangeContext>)

    const { result } = renderHook(() => useDerivedDepositInfo(depositState))

    expect(result.current.currencyAmounts?.[PositionField.TOKEN1]?.quotient.toString()).toBe('0')
  })
})

describe('useInitialPoolInputs', () => {
  const mainnetWeth = WRAPPED_NATIVE_CURRENCY[UniverseChainId.Mainnet]?.address

  beforeEach(() => {
    jest.clearAllMocks()
    useEnabledChainsMock.mockReturnValue({
      defaultChainId: UniverseChainId.Mainnet,
      chains: [UniverseChainId.Mainnet],
    } as ReturnType<typeof useEnabledChains>)
    useSupportedChainIdMock.mockImplementation((chainId) => chainId)
    useUrlContextMock.mockReturnValue(createMockUrlContext())
    useCurrencyMock.mockImplementation((address) => {
      if (address === 'ETH' || address === NATIVE_CHAIN_ID) {
        return ETH
      }
      if (address === mainnetWeth) {
        return WETH
      }
      if (address === DAI.address) {
        return DAI
      }
      return undefined
    })
  })

  it('should default to native token when URL has no currency params', () => {
    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current[PositionField.TOKEN0]).toEqual(nativeOnChain(UniverseChainId.Mainnet))
    expect(result.current[PositionField.TOKEN1]).toBeUndefined()
    expect(result.current.hook).toBeUndefined()
  })

  it('should parse currencyA and currencyB from query string', () => {
    useUrlContextMock.mockReturnValue(
      createMockUrlContext({
        parsedQueryString: {
          currencyA: 'ETH',
          currencyB: DAI.address,
        },
      }),
    )
    useCurrencyMock.mockImplementation((address) => {
      if (address === 'ETH' || address === NATIVE_CHAIN_ID) {
        return ETH
      }
      if (address === DAI.address) {
        return DAI
      }
      return undefined
    })

    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current[PositionField.TOKEN0]).toBe(ETH)
    expect(result.current[PositionField.TOKEN1]).toBe(DAI)
  })

  it('should drop duplicate currencyB when it matches currencyA', () => {
    useUrlContextMock.mockReturnValue(
      createMockUrlContext({
        parsedQueryString: {
          currencyA: DAI.address,
          currencyB: DAI.address,
        },
      }),
    )

    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current[PositionField.TOKEN0]).toBe(DAI)
    expect(result.current[PositionField.TOKEN1]).toBeUndefined()
  })

  it('should clear currencyB when both sides are ETH/WETH', () => {
    useUrlContextMock.mockReturnValue(
      createMockUrlContext({
        parsedQueryString: {
          currencyA: 'ETH',
          currencyB: mainnetWeth,
        },
      }),
    )

    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current[PositionField.TOKEN0]).toBe(ETH)
    expect(result.current[PositionField.TOKEN1]).toBeUndefined()
  })

  it('should parse valid hook address from query string', () => {
    const hook = '0x00000000000000000000000000000000000000aa'
    useUrlContextMock.mockReturnValue(
      createMockUrlContext({
        parsedQueryString: { hook },
      }),
    )

    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current.hook).toBe(getValidAddress(hook, true, false))
  })

  it('should ignore invalid hook address', () => {
    useUrlContextMock.mockReturnValue(
      createMockUrlContext({
        parsedQueryString: { hook: 'not-an-address' },
      }),
    )

    const { result } = renderHook(() => useInitialPoolInputs())

    expect(result.current.hook).toBeUndefined()
  })
})
