import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import {
  applyActivityUpdate,
  applyBatchTransactionHash,
} from 'state/activity/applyActivityUpdate'
import { BatchTransactionUpdate, OrderUpdate, TransactionUpdate } from 'state/activity/types'
import { updateSignature } from 'state/signatures/reducer'
import {
  SignatureType,
  UnfilledUniswapXOrderDetails,
  UniswapXOrderDetails,
} from 'state/signatures/types'
import {
  addTransaction,
  applyTransactionHashToBatch,
  finalizeTransaction,
} from 'state/transactions/reducer'
import { ExactInputSwapTransactionInfo, TransactionInfo, WebTransactionType } from 'state/transactions/types'
import { logSwapFinalized, logUniswapXSwapFinalized } from 'tracing/swapFlowLoggers'
import { UniswapXOrderStatus } from 'types/uniswapx'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TradeType } from '@uniswap/sdk-core'

jest.mock('tracing/swapFlowLoggers', () => ({
  logSwapFinalized: jest.fn(),
  logUniswapXSwapFinalized: jest.fn(),
}))

const mockSwapInfo: TransactionInfo = {
  type: UniswapTransactionType.WebOnly,
  webType: WebTransactionType.SWAP,
  inputCurrencyId: 'ETH',
  outputCurrencyId: 'USDC',
  tradeType: 0,
  isUniswapXOrder: false,
}

function createBatchActivity(overrides?: {
  batchId?: string
  onChainHash?: string
}): BatchTransactionUpdate {
  const batchId = overrides?.batchId ?? '0xbatch'
  return {
    type: 'transaction',
    chainId: UniverseChainId.Mainnet,
    original: {
      hash: batchId,
      from: '0xabc',
      status: TransactionStatus.Pending,
      addedTime: 1,
      info: mockSwapInfo,
      batchInfo: { batchId, chainId: UniverseChainId.Mainnet, connectorId: 'metaMask' },
    },
    update: {
      status: TransactionStatus.Confirmed,
      info: mockSwapInfo,
      hash: overrides?.onChainHash ?? '0xrealhash',
    },
  }
}

describe('applyBatchTransactionHash', () => {
  it('dispatches hash migration and removes placeholder popup', () => {
    const dispatch = jest.fn()
    const removePopupSpy = jest.spyOn(popupRegistry, 'removePopup').mockImplementation(() => {})

    applyBatchTransactionHash(createBatchActivity(), '0xrealhash', dispatch)

    expect(dispatch).toHaveBeenCalledWith(
      applyTransactionHashToBatch({
        account: '0xabc',
        batchId: '0xbatch',
        chainId: UniverseChainId.Mainnet,
        hash: '0xrealhash',
      }),
    )
    expect(removePopupSpy).toHaveBeenCalledWith('0xbatch')
  })
})

describe('applyActivityUpdate batch flow', () => {
  let dispatch: jest.Mock
  let addPopupSpy: jest.SpyInstance
  let removePopupSpy: jest.SpyInstance

  beforeEach(() => {
    dispatch = jest.fn()
    addPopupSpy = jest.spyOn(popupRegistry, 'addPopup').mockImplementation(() => {})
    removePopupSpy = jest.spyOn(popupRegistry, 'removePopup').mockImplementation(() => {})
    jest.clearAllMocks()
  })

  afterEach(() => {
    addPopupSpy.mockRestore()
    removePopupSpy.mockRestore()
  })

  it('migrates batch hash, finalizes, and shows popup keyed by on-chain hash', () => {
    applyActivityUpdate(createBatchActivity(), { dispatch, analyticsContext: {} })

    expect(dispatch).toHaveBeenCalledWith(
      applyTransactionHashToBatch({
        account: '0xabc',
        batchId: '0xbatch',
        chainId: UniverseChainId.Mainnet,
        hash: '0xrealhash',
      }),
    )
    expect(removePopupSpy).toHaveBeenCalledWith('0xbatch')
    expect(dispatch).toHaveBeenCalledWith(
      finalizeTransaction({
        account: '0xabc',
        chainId: UniverseChainId.Mainnet,
        hash: '0xrealhash',
        status: TransactionStatus.Confirmed,
        info: mockSwapInfo,
      }),
    )
    expect(addPopupSpy).toHaveBeenCalledWith(
      { type: PopupType.Transaction, hash: '0xrealhash', chainId: UniverseChainId.Mainnet },
      '0xrealhash',
      expect.any(Number),
    )
    expect(logSwapFinalized).toHaveBeenCalledWith(
      '0xrealhash',
      '0xbatch',
      UniverseChainId.Mainnet,
      UniverseChainId.Mainnet,
      {},
      TransactionStatus.Confirmed,
      WebTransactionType.SWAP,
    )
  })

  it('refreshes placeholder popup when batch fails without on-chain hash', () => {
    const activity: BatchTransactionUpdate = {
      ...createBatchActivity(),
      update: { status: TransactionStatus.Failed, info: mockSwapInfo },
    }

    applyActivityUpdate(activity, { dispatch, analyticsContext: {} })

    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: applyTransactionHashToBatch.type }),
    )
    expect(removePopupSpy).toHaveBeenCalledWith('0xbatch')
    expect(dispatch).toHaveBeenCalledWith(
      finalizeTransaction({
        account: '0xabc',
        chainId: UniverseChainId.Mainnet,
        hash: '0xbatch',
        status: TransactionStatus.Failed,
        info: mockSwapInfo,
      }),
    )
    expect(addPopupSpy).toHaveBeenCalledWith(
      { type: PopupType.Transaction, hash: '0xbatch', chainId: UniverseChainId.Mainnet },
      '0xbatch',
      expect.any(Number),
    )
  })

  it('refreshes classic swap toast on finalize so Confirmed ActivityPopup can mount', () => {
    const activity: TransactionUpdate = {
      type: 'transaction',
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0xrealhash',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockSwapInfo,
      },
      update: { status: TransactionStatus.Confirmed, info: mockSwapInfo },
    }

    applyActivityUpdate(activity, { dispatch, analyticsContext: {} })

    expect(removePopupSpy).toHaveBeenCalledWith('0xrealhash')
    expect(addPopupSpy).toHaveBeenCalledWith(
      { type: PopupType.Transaction, hash: '0xrealhash', chainId: UniverseChainId.Mainnet },
      '0xrealhash',
      expect.any(Number),
    )
  })

  it('uses batchInfo.chainId for finalize when envelope chainId differs', () => {
    const activity: BatchTransactionUpdate = {
      ...createBatchActivity(),
      chainId: UniverseChainId.ArbitrumOne,
      update: { status: TransactionStatus.Failed, info: mockSwapInfo },
    }

    applyActivityUpdate(activity, { dispatch, analyticsContext: {} })

    expect(dispatch).toHaveBeenCalledWith(
      finalizeTransaction({
        account: '0xabc',
        chainId: UniverseChainId.Mainnet,
        hash: '0xbatch',
        status: TransactionStatus.Failed,
        info: mockSwapInfo,
      }),
    )
  })
})

describe('applyActivityUpdate UniswapX FILLED', () => {
  let dispatch: jest.Mock
  let addPopupSpy: jest.SpyInstance
  let removePopupSpy: jest.SpyInstance

  beforeEach(() => {
    dispatch = jest.fn()
    addPopupSpy = jest.spyOn(popupRegistry, 'addPopup').mockImplementation(() => {})
    removePopupSpy = jest.spyOn(popupRegistry, 'removePopup').mockImplementation(() => {})
    jest.clearAllMocks()
  })

  afterEach(() => {
    addPopupSpy.mockRestore()
    removePopupSpy.mockRestore()
  })

  it('should updateSignature, confirm fill immediately, and replace Order toast with Swapped popup', () => {
    // Production UniswapXOrderDetails.swapInfo: ExactInput + isUniswapXOrder: true (literal).
    const swapInfo: ExactInputSwapTransactionInfo & { isUniswapXOrder: true } = {
      type: UniswapTransactionType.Swap,
      tradeType: TradeType.EXACT_INPUT,
      inputCurrencyId: '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      outputCurrencyId: '1-0x6b175474e89094c44da98b954eedeac495271d0f',
      inputCurrencyAmountRaw: '300000000',
      expectedOutputCurrencyAmountRaw: '1',
      minimumOutputCurrencyAmountRaw: '1',
      isUniswapXOrder: true,
    }
    const original: UnfilledUniswapXOrderDetails = {
      type: SignatureType.SIGN_UNISWAPX_V2_ORDER,
      id: '0xorder',
      addedTime: 1,
      chainId: UniverseChainId.Mainnet,
      offerer: '0xAbc',
      orderHash: '0xorder',
      status: UniswapXOrderStatus.OPEN,
      swapInfo,
    }
    const activity: OrderUpdate = {
      type: 'signature',
      chainId: UniverseChainId.Mainnet,
      original,
      update: {
        status: UniswapXOrderStatus.FILLED,
        txHash: '0xfill',
        swapInfo,
      },
    }

    applyActivityUpdate(activity, { dispatch, analyticsContext: {} })

    const filledOrder: UniswapXOrderDetails = {
      ...original,
      status: UniswapXOrderStatus.FILLED,
      txHash: '0xfill',
      swapInfo,
    }
    expect(dispatch).toHaveBeenCalledWith(updateSignature(filledOrder))
    expect(dispatch).toHaveBeenCalledWith(
      addTransaction({
        chainId: UniverseChainId.Mainnet,
        from: '0xAbc',
        hash: '0xfill',
        info: swapInfo,
      }),
    )
    expect(dispatch).toHaveBeenCalledWith(
      finalizeTransaction({
        account: '0xAbc',
        chainId: UniverseChainId.Mainnet,
        hash: '0xfill',
        status: TransactionStatus.Confirmed,
      }),
    )
    // Signature Redux update must precede toast migration (same closed loop as updater.tsx).
    const dispatchOrder = dispatch.mock.calls.map((call) => call[0]?.type)
    expect(dispatchOrder.indexOf(updateSignature.type)).toBeLessThan(
      dispatchOrder.indexOf(addTransaction.type),
    )
    expect(dispatchOrder.indexOf(addTransaction.type)).toBeLessThan(
      dispatchOrder.indexOf(finalizeTransaction.type),
    )
    expect(removePopupSpy).toHaveBeenCalledWith('0xorder')
    expect(addPopupSpy).toHaveBeenCalledWith(
      { type: PopupType.Transaction, hash: '0xfill', chainId: UniverseChainId.Mainnet },
      '0xfill',
      expect.any(Number),
    )
    expect(logUniswapXSwapFinalized).toHaveBeenCalledWith(
      '0xfill',
      '0xorder',
      UniverseChainId.Mainnet,
      {},
      SignatureType.SIGN_UNISWAPX_V2_ORDER,
      UniswapXOrderStatus.FILLED,
    )
  })
})
