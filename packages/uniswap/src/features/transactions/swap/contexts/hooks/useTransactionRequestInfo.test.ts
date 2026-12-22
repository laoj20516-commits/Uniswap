import { providers } from 'ethers/lib/ethers'
import { useTradingApiSwapQuery } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwapQuery'
import { AccountMeta, AccountType } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import * as gasHooks from 'uniswap/src/features/gas/hooks'
import { GasFeeResult } from 'uniswap/src/features/gas/types'
import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import { usePermit2SignatureWithData } from 'uniswap/src/features/transactions/swap/contexts/hooks/usePermit2Signature'
import { useTransactionRequestInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTransactionRequestInfo'
import { useWrapTransactionRequest } from 'uniswap/src/features/transactions/swap/contexts/hooks/useWrapTransactionRequest'
import { useV4SwapEnabled } from 'uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled'
import { SwapData } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/evm/evmSwapRepository'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { ETH, WETH } from 'uniswap/src/test/fixtures'
import {
  createMockApprovalTxInfo,
  createMockDerivedSwapInfo,
} from 'uniswap/src/test/fixtures/transactions/swap'
import { renderHookWithProviders } from 'uniswap/src/test/render'

jest.mock('uniswap/src/data/apiClients/tradingApi/useTradingApiSwapQuery', () => ({
  useTradingApiSwapQuery: jest.fn(),
}))
jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/usePermit2Signature', () => ({
  usePermit2SignatureWithData: jest.fn(),
}))
jest.mock(
  'uniswap/src/features/transactions/swap/contexts/hooks/useWrapTransactionRequest',
  () => ({
    useWrapTransactionRequest: jest.fn(),
  }),
)
jest.mock('uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled', () => ({
  useV4SwapEnabled: jest.fn(),
}))
// `useSwapDelegationAddress` reads chainId from `SwapFormContext`; provider needs a derived stub.
jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))
jest.mock('uniswap/src/features/gating/hooks', () => {
  const actual = jest.requireActual<typeof import('uniswap/src/features/gating/hooks')>(
    'uniswap/src/features/gating/hooks',
  )
  return {
    ...actual,
    useDynamicConfigValue: jest
      .fn()
      .mockImplementation((config: unknown, key: unknown, defaultVal: unknown) => {
        return defaultVal
      }),
    // Avoid Statsig client warnings while still exercising real `useActiveGasStrategy` / `useShadowGasStrategies` (not ready → defaults).
    useStatsigClientStatus: jest.fn(() => ({
      isStatsigLoading: false,
      isStatsigReady: false,
      isStatsigUninitialized: true,
    })),
  }
})

const mockUseTradingApiSwapQuery = useTradingApiSwapQuery as jest.Mock
const mockUsePermit2SignatureWithData = usePermit2SignatureWithData as jest.Mock
const mockUseWrapTransactionRequest = useWrapTransactionRequest as jest.Mock
const mockUseTransactionGasFee = jest.spyOn(gasHooks, 'useTransactionGasFee')
const mockUseV4SwapEnabled = useV4SwapEnabled as jest.Mock
const mockedUseDerivedSwapInfo = jest.mocked(useDerivedSwapInfo)

describe('useTransactionRequestInfo', () => {
  const mockAccount: AccountMeta = { address: '0x123', type: AccountType.SignerMnemonic }
  const mockWrapGasFee: GasFeeResult = {
    value: '250000',
    params: {
      gasLimit: '250000',
      maxFeePerGas: '300000',
      maxPriorityFeePerGas: '350000',
    },
    isLoading: false,
    error: null,
  }
  const swapQueryResult = {
    data: {
      requestId: '123',
      transactions: [
        {
          from: '0x123',
          data: '0x',
          value: '0',
          to: '0xSwap',
          chainId: UniverseChainId.Mainnet,
          gasLimit: '500000',
          maxFeePerGas: '600000',
          maxPriorityFeePerGas: '700000',
        },
      ],
    } satisfies SwapData,
    error: null,
    isLoading: false,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    mockUseTransactionGasFee.mockReset()
    mockedUseDerivedSwapInfo.mockReturnValue(
      createMockDerivedSwapInfo(ETH, WETH, '1000000000000000000', '1000000000'),
    )
  })

  it('should include gas fee values from wrapGasFee in the returned wrap transactionRequest', () => {
    // Swap needs wrapping
    const mockDerivedSwapInfo = createMockDerivedSwapInfo(
      ETH,
      WETH,
      '1000000000000000000',
      '1000000000',
      {
        wrapType: WrapType.Wrap,
      },
    )
    mockedUseDerivedSwapInfo.mockReturnValue(mockDerivedSwapInfo)
    mockUseWrapTransactionRequest.mockReturnValue({
      to: '0xWrap',
      chainId: UniverseChainId.Mainnet,
    })
    mockUsePermit2SignatureWithData.mockReturnValue({ signature: undefined, isLoading: false })
    mockUseTradingApiSwapQuery.mockReturnValue(swapQueryResult)
    mockUseTransactionGasFee.mockReturnValue(mockWrapGasFee)
    mockUseV4SwapEnabled.mockReturnValue(true)

    const { result } = renderHookWithProviders(
      () =>
        useTransactionRequestInfo({
          derivedSwapInfo: mockDerivedSwapInfo,
          approvalTxInfo: createMockApprovalTxInfo(),
          account: mockAccount,
        }),
      { withSwapFormProvider: true },
    )

    expect(result.current.txRequests?.[0]).toMatchObject<providers.TransactionRequest>({
      to: '0xWrap',
      chainId: UniverseChainId.Mainnet,
      gasLimit: '250000',
      maxFeePerGas: '300000',
      maxPriorityFeePerGas: '350000',
    })
  })

  it('should return the swap transactionRequest when wrap is not applicable', () => {
    // Swap does not need wrapping
    const mockDerivedSwapInfo = createMockDerivedSwapInfo(
      ETH,
      WETH,
      '1000000000000000000',
      '1000000000',
    )
    mockedUseDerivedSwapInfo.mockReturnValue(mockDerivedSwapInfo)

    mockUseWrapTransactionRequest.mockReturnValue(null)
    mockUsePermit2SignatureWithData.mockReturnValue({ signature: undefined, isLoading: false })
    mockUseTradingApiSwapQuery.mockReturnValue(swapQueryResult)
    mockUseTransactionGasFee.mockReturnValue({ error: null, isLoading: false })
    mockUseV4SwapEnabled.mockReturnValue(true)

    const { result } = renderHookWithProviders(
      () =>
        useTransactionRequestInfo({
          derivedSwapInfo: mockDerivedSwapInfo,
          approvalTxInfo: createMockApprovalTxInfo(),
          account: mockAccount,
        }),
      { withSwapFormProvider: true },
    )

    expect(result.current.txRequests?.[0]).toMatchObject<providers.TransactionRequest>({
      to: '0xSwap',
      chainId: UniverseChainId.Mainnet,
      gasLimit: '500000',
      maxFeePerGas: '600000',
      maxPriorityFeePerGas: '700000',
    })
  })
})
