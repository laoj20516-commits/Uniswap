import { renderHook } from '@testing-library/react-hooks'
import { CurrencyAmount, Token } from '@uniswap/sdk-core'
import { DAI, USDC } from 'uniswap/src/constants/tokens'
import { useCheckApprovalQuery } from 'uniswap/src/data/apiClients/tradingApi/useCheckApprovalQuery'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__/index'
import { FeeType } from 'uniswap/src/data/tradingApi/types'
import { AccountMeta, AccountType } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DEFAULT_GAS_STRATEGY } from 'uniswap/src/features/gas/hooks'
import {
  TokenApprovalInfoParams,
  useTokenApprovalInfo,
} from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import { ApprovalAction } from 'uniswap/src/features/transactions/swap/types/trade'
import { GasFeeEstimates } from 'uniswap/src/features/transactions/types/transactionDetails'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { getLogger } from 'utilities/src/logger/logger'

jest.mock('uniswap/src/data/apiClients/tradingApi/useCheckApprovalQuery', () => ({
  useCheckApprovalQuery: jest.fn(),
}))
jest.mock('uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics', () => ({
  publishSwapApprovalDiagnostic: jest.fn(),
  buildSwapCheckApprovalErrorContext: jest.fn((ctx) => ctx),
}))
jest.mock('uniswap/src/features/transactions/swap/services/swapE2eDiagnostics', () => ({
  recordSwapE2eDiagnostic: jest.fn(),
}))
jest.mock('utilities/src/logger/logger', () => {
  const mock = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    setDatadogEnabled: jest.fn(),
  }
  return { getLogger: (): typeof mock => mock }
})
const mockUseCheckApprovalQuery = useCheckApprovalQuery as jest.Mock

describe('useTokenApprovalInfo', () => {
  const mockAccount: AccountMeta = { address: '0x123', type: AccountType.SignerMnemonic }

  const mockTokenIn = new Token(
    UniverseChainId.Mainnet,
    DAI.address,
    DAI.decimals,
    DAI.symbol,
    DAI.name,
  )
  const mockTokenOut = new Token(
    UniverseChainId.Mainnet,
    USDC.address,
    USDC.decimals,
    USDC.symbol,
    USDC.name,
  )

  const mockCurrencyInAmount = CurrencyAmount.fromRawAmount(mockTokenIn, '1000000000000000000') // 1 TKIN
  const mockCurrencyOutAmount = CurrencyAmount.fromRawAmount(mockTokenOut, '2000000000000000000') // 2 TKOUT

  const mockParams: TokenApprovalInfoParams = {
    chainId: UniverseChainId.Mainnet,
    wrapType: WrapType.NotApplicable,
    currencyInAmount: mockCurrencyInAmount,
    currencyOutAmount: mockCurrencyOutAmount,
    routing: Routing.CLASSIC,
    account: mockAccount,
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return Permit2Approve action with correct txRequest and gas info', () => {
    const mockGasEstimates: GasFeeEstimates = {
      activeEstimate: {
        gasLimit: '500000',
        gasFee: '600000',
        maxFeePerGas: '700000',
        maxPriorityFeePerGas: '800000',
        type: FeeType.EIP1559,
        strategy: DEFAULT_GAS_STRATEGY,
      },
      shadowEstimates: [],
    }

    mockUseCheckApprovalQuery.mockReturnValue({
      data: {
        approval: {
          to: '0x456',
          chainId: UniverseChainId.Mainnet,
          gasLimit: '100000',
          maxFeePerGas: '300000',
          maxPriorityFeePerGas: '400000',
        },
        gasFee: '200000',
        gasEstimates: [mockGasEstimates.activeEstimate],
      },
      isLoading: false,
      isFetching: false,
      isFetched: true,
      error: null,
    })

    const { result } = renderHook(() => useTokenApprovalInfo(mockParams))

    expect(result.current).toEqual({
      tokenApprovalInfo: {
        action: ApprovalAction.Permit2Approve,
        txRequest: {
          to: '0x456',
          chainId: UniverseChainId.Mainnet,
          gasLimit: '100000',
          maxFeePerGas: '300000',
          maxPriorityFeePerGas: '400000',
        },
        cancelTxRequest: null,
      },
      noApprovalRequiredFromApi: false,
      approvalBatchedWithSwap: false,
      approvalCheckSettled: true,
      approvalCheckInFlight: false,
      preservedNoApprovalRequiredFromApi: false,
      approvalGasFeeResult: {
        value: '200000',
        displayValue: '173913',
        isLoading: false,
        error: null,
        gasEstimates: mockGasEstimates,
        activeEstimate: mockGasEstimates.activeEstimate,
      },
      revokeGasFeeResult: {
        value: '0',
        displayValue: '0',
        isLoading: false,
        error: null,
      },
    })
  })

  it('should handle undefined approval data gracefully', () => {
    mockUseCheckApprovalQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isFetched: false,
      error: null,
    })

    const { result } = renderHook(() => useTokenApprovalInfo(mockParams))

    expect(result.current).toEqual({
      tokenApprovalInfo: {
        action: ApprovalAction.Unknown,
        txRequest: null,
        cancelTxRequest: null,
      },
      noApprovalRequiredFromApi: false,
      approvalBatchedWithSwap: false,
      approvalCheckSettled: false,
      approvalCheckInFlight: false,
      preservedNoApprovalRequiredFromApi: false,
      approvalGasFeeResult: {
        value: undefined,
        displayValue: undefined,
        isLoading: false,
        error: new Error('Approval action unknown'),
        gasEstimates: undefined,
        activeEstimate: undefined,
      },
      revokeGasFeeResult: {
        value: undefined,
        displayValue: undefined,
        isLoading: false,
        error: new Error('Approval action unknown'),
        gasEstimates: undefined,
        activeEstimate: undefined,
      },
    })
  })

  it('should handle error state correctly', () => {
    const mockError = new Error('Approval check failed')
    mockUseCheckApprovalQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isFetched: true,
      error: mockError,
    })

    const { result } = renderHook(() => useTokenApprovalInfo(mockParams))

    expect(getLogger().error).toHaveBeenCalledWith(mockError, {
      tags: { file: 'useTokenApprovalInfo', function: 'useTokenApprovalInfo' },
      extra: {
        approvalRequestArgs: expect.any(Object),
      },
    })
    expect(result.current).toEqual({
      tokenApprovalInfo: {
        action: ApprovalAction.Unknown,
        txRequest: null,
        cancelTxRequest: null,
      },
      noApprovalRequiredFromApi: false,
      approvalBatchedWithSwap: false,
      approvalCheckSettled: true,
      approvalCheckInFlight: false,
      preservedNoApprovalRequiredFromApi: false,
      approvalGasFeeResult: {
        value: undefined,
        displayValue: undefined,
        isLoading: false,
        error: new Error('Approval action unknown'),
        gasEstimates: undefined,
        activeEstimate: undefined,
      },
      revokeGasFeeResult: {
        value: undefined,
        displayValue: undefined,
        isLoading: false,
        error: new Error('Approval action unknown'),
        gasEstimates: undefined,
        activeEstimate: undefined,
      },
    })
  })

  it('keeps Permit2Approve txRequest when check_approval refetch fails with 504 and keepPreviousData retains approval', () => {
    const mockGasEstimates: GasFeeEstimates = {
      activeEstimate: {
        gasLimit: '500000',
        gasFee: '600000',
        maxFeePerGas: '700000',
        maxPriorityFeePerGas: '800000',
        type: FeeType.EIP1559,
        strategy: DEFAULT_GAS_STRATEGY,
      },
      shadowEstimates: [],
    }

    const staleApprovalTx = {
      to: '0x456',
      chainId: UniverseChainId.Mainnet,
      gasLimit: '100000',
      maxFeePerGas: '300000',
      maxPriorityFeePerGas: '400000',
    }

    const checkApproval504Error = new Error('Request duration limit reached.')

    mockUseCheckApprovalQuery.mockReturnValue({
      data: {
        approval: staleApprovalTx,
        gasFee: '200000',
        gasEstimates: [mockGasEstimates.activeEstimate],
      },
      isLoading: false,
      isFetching: true,
      isFetched: true,
      error: checkApproval504Error,
    })

    const { result } = renderHook(() => useTokenApprovalInfo(mockParams))

    expect(getLogger().error).toHaveBeenCalledWith(checkApproval504Error, {
      tags: { file: 'useTokenApprovalInfo', function: 'useTokenApprovalInfo' },
      extra: {
        approvalRequestArgs: expect.any(Object),
      },
    })
    expect(result.current).toEqual({
      tokenApprovalInfo: {
        action: ApprovalAction.Permit2Approve,
        txRequest: staleApprovalTx,
        cancelTxRequest: null,
      },
      noApprovalRequiredFromApi: false,
      approvalBatchedWithSwap: false,
      approvalCheckSettled: true,
      approvalCheckInFlight: false,
      preservedNoApprovalRequiredFromApi: false,
      approvalGasFeeResult: {
        value: '200000',
        displayValue: '173913',
        isLoading: false,
        error: null,
        gasEstimates: mockGasEstimates,
        activeEstimate: mockGasEstimates.activeEstimate,
      },
      revokeGasFeeResult: {
        value: '0',
        displayValue: '0',
        isLoading: false,
        error: null,
      },
    })
  })

  it('keeps ApprovalAction.None when approval:null was seen and refetch times out', () => {
    const checkApprovalTimeoutError = new Error('Request duration limit reached.')

    mockUseCheckApprovalQuery.mockReturnValue({
      data: { approval: null, gasFee: '0' },
      isLoading: false,
      isFetching: false,
      isFetched: true,
      error: undefined,
    })

    const { result, rerender } = renderHook(() => useTokenApprovalInfo(mockParams))
    expect(result.current.noApprovalRequiredFromApi).toBe(true)

    mockUseCheckApprovalQuery.mockReturnValue({
      data: { approval: null, gasFee: '0' },
      isLoading: false,
      isFetching: true,
      isFetched: true,
      error: checkApprovalTimeoutError,
    })
    rerender()

    expect(result.current).toMatchObject({
      tokenApprovalInfo: {
        action: ApprovalAction.None,
        txRequest: null,
        cancelTxRequest: null,
      },
      approvalCheckSettled: true,
      approvalCheckInFlight: false,
      preservedNoApprovalRequiredFromApi: true,
    })
  })
})
