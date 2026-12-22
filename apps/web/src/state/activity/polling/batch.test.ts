import { finalizeBatchForTests, PendingBatchDetails } from 'state/activity/polling/batch'
import { TransactionInfo, WebTransactionType } from 'state/transactions/types'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const mockSwapInfo: TransactionInfo = {
  type: UniswapTransactionType.WebOnly,
  webType: WebTransactionType.SWAP,
  inputCurrencyId: 'ETH',
  outputCurrencyId: 'USDC',
  tradeType: 0,
  isUniswapXOrder: false,
}

describe('finalizeBatchForTests', () => {
  it('emits a transaction activity update with status, hash, and info only', () => {
    const onActivityUpdate = jest.fn()
    const transaction: PendingBatchDetails = {
      hash: '0xbatch',
      from: '0xabc',
      status: TransactionStatus.Pending,
      addedTime: 1,
      info: mockSwapInfo,
      batchInfo: { batchId: '0xbatch', chainId: UniverseChainId.Mainnet, connectorId: 'metaMask' },
    }

    finalizeBatchForTests({
      transaction,
      onActivityUpdate,
      hash: '0xreal',
      status: TransactionStatus.Confirmed,
    })

    expect(onActivityUpdate).toHaveBeenCalledWith({
      type: 'transaction',
      chainId: UniverseChainId.Mainnet,
      update: { status: TransactionStatus.Confirmed, hash: '0xreal', info: mockSwapInfo },
      original: transaction,
    })
  })
})
