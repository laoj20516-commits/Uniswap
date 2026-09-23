import { ActivityUpdate, isBatchTransactionUpdate } from 'state/activity/types'
import { SignatureType, UniswapXOrderDetails } from 'state/signatures/types'
import { TransactionInfo, WebTransactionType } from 'state/transactions/types'
import { TradeType } from '@uniswap/sdk-core'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { UniswapXOrderStatus } from 'types/uniswapx'

const mockSwapInfo: TransactionInfo = {
  type: UniswapTransactionType.WebOnly,
  webType: WebTransactionType.SWAP,
  inputCurrencyId: 'ETH',
  outputCurrencyId: 'USDC',
  tradeType: 0,
  isUniswapXOrder: false,
}

const mockOrder: UniswapXOrderDetails = {
  type: SignatureType.SIGN_UNISWAPX_ORDER,
  orderHash: '0xorder',
  status: UniswapXOrderStatus.OPEN,
  id: '1',
  addedTime: 1,
  chainId: UniverseChainId.Mainnet,
  offerer: '0xabc',
  swapInfo: {
    isUniswapXOrder: true,
    type: UniswapTransactionType.Swap,
    inputCurrencyAmountRaw: '1',
    expectedOutputCurrencyAmountRaw: '1',
    minimumOutputCurrencyAmountRaw: '1',
    inputCurrencyId: 'ETH',
    outputCurrencyId: 'USDC',
    tradeType: TradeType.EXACT_INPUT,
  },
}

describe('isBatchTransactionUpdate', () => {
  it('returns true when original transaction has batchInfo', () => {
    const activity: ActivityUpdate = {
      type: 'transaction',
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0xbatch',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockSwapInfo,
        batchInfo: { batchId: '0xbatch', chainId: UniverseChainId.Mainnet, connectorId: 'metaMask' },
      },
      update: { status: TransactionStatus.Confirmed, info: mockSwapInfo, hash: '0xreal' },
    }

    expect(isBatchTransactionUpdate(activity)).toBe(true)
  })

  it('returns false for non-transaction activity updates', () => {
    const activity: ActivityUpdate = {
      type: 'signature',
      chainId: UniverseChainId.Mainnet,
      original: mockOrder,
      update: { status: UniswapXOrderStatus.CANCELLED, swapInfo: mockOrder.swapInfo },
    }

    expect(isBatchTransactionUpdate(activity)).toBe(false)
  })

  it('returns false when batchInfo is missing', () => {
    const activity: ActivityUpdate = {
      type: 'transaction',
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0x123',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockSwapInfo,
      },
      update: { status: TransactionStatus.Confirmed, info: mockSwapInfo },
    }

    expect(isBatchTransactionUpdate(activity)).toBe(false)
  })

  it('returns false when batchInfo is an empty object', () => {
    const activity = {
      type: 'transaction' as const,
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0x123',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockSwapInfo,
        batchInfo: {},
      },
      update: { status: TransactionStatus.Confirmed, info: mockSwapInfo },
    }

    expect(isBatchTransactionUpdate(activity as ActivityUpdate)).toBe(false)
  })

  it('returns false when batchInfo.batchId is empty', () => {
    const activity = {
      type: 'transaction' as const,
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0x123',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockSwapInfo,
        batchInfo: { batchId: '', chainId: UniverseChainId.Mainnet },
      },
      update: { status: TransactionStatus.Confirmed, info: mockSwapInfo },
    }

    expect(isBatchTransactionUpdate(activity as ActivityUpdate)).toBe(false)
  })
})
