import {
  BridgeTransactionDetailsWithChainId,
  buildBridgeTransactionUpdate,
  notifyBridgeSwapStatusesFromResponse,
} from 'state/activity/polling/bridge'
import { TransactionUpdate } from 'state/activity/types'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { SwapStatus } from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  BridgeTransactionInfo,
  TransactionType as UniswapTransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'

const mockBridgeInfo: BridgeTransactionInfo = {
  type: UniswapTransactionType.Bridge,
  inputCurrencyId: 'ETH',
  inputCurrencyAmountRaw: '1000000',
  outputCurrencyId: 'USDC',
  outputCurrencyAmountRaw: '2000000',
  inputChainId: UniverseChainId.Mainnet,
  outputChainId: UniverseChainId.ArbitrumOne,
  depositConfirmed: true,
}

const bridgeTxWithChainId: BridgeTransactionDetailsWithChainId = {
  hash: '0xbridge',
  from: '0xabc',
  status: TransactionStatus.Pending,
  addedTime: 1,
  info: mockBridgeInfo,
  chainId: UniverseChainId.Mainnet,
}

describe('buildBridgeTransactionUpdate', () => {
  it('emits update with status, info, and hash only (no full transaction spread)', () => {
    const activity = buildBridgeTransactionUpdate(bridgeTxWithChainId, TransactionStatus.Confirmed)

    expect(activity).toEqual({
      type: 'transaction',
      chainId: UniverseChainId.Mainnet,
      original: {
        hash: '0xbridge',
        from: '0xabc',
        status: TransactionStatus.Pending,
        addedTime: 1,
        info: mockBridgeInfo,
      },
      update: {
        status: TransactionStatus.Confirmed,
        info: mockBridgeInfo,
        hash: '0xbridge',
      },
    } satisfies TransactionUpdate)
  })
})

describe('notifyBridgeSwapStatusesFromResponse', () => {
  it('calls onActivityUpdate with contract-compliant transaction updates', () => {
    const onActivityUpdate = jest.fn()

    notifyBridgeSwapStatusesFromResponse({
      txs: [bridgeTxWithChainId],
      swaps: [{ txHash: '0xbridge', status: SwapStatus.SUCCESS }],
      onActivityUpdate,
    })

    expect(onActivityUpdate).toHaveBeenCalledTimes(1)
    expect(onActivityUpdate.mock.calls[0][0].update).toEqual({
      status: TransactionStatus.Confirmed,
      info: mockBridgeInfo,
      hash: '0xbridge',
    })
    expect(onActivityUpdate.mock.calls[0][0].original).not.toHaveProperty('chainId')
  })
})
