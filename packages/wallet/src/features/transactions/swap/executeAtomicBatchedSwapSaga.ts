import { SagaIterator } from 'redux-saga'
import { call, put } from 'typed-redux-saga'
import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { fetchWalletEncoding7702 } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import type { WalletEncode7702RequestBody } from 'uniswap/src/data/tradingApi/__generated__'
import { SignerMnemonicAccountMeta } from 'uniswap/src/features/accounts/types'
import { SwapTradeBaseProperties } from 'uniswap/src/features/telemetry/types'
import { ValidatedTransactionRequest } from 'uniswap/src/features/transactions/swap/utils/trade'
import {
  BridgeTransactionInfo,
  ExactInputSwapTransactionInfo,
  ExactOutputSwapTransactionInfo,
  TransactionOptions,
  TransactionOriginType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { addBatchedTransaction } from 'wallet/src/features/batchedTransactions/slice'
import { generateBatchId } from 'wallet/src/features/batchedTransactions/utils'
import {
  ExecuteTransactionParams,
  executeTransaction,
} from 'wallet/src/features/transactions/executeTransaction/executeTransactionSaga'

export type ExecuteAtomicBatchedSwapParams = {
  account: SignerMnemonicAccountMeta
  chainId: number
  batchedTxRequests: ValidatedTransactionRequest[]
  typeInfo: ExactInputSwapTransactionInfo | ExactOutputSwapTransactionInfo | BridgeTransactionInfo
  analytics: SwapTradeBaseProperties
  txId?: string
  submitViaPrivateRpc: boolean
  userSubmissionTimestampMs: number
}

/** Wallet-native EIP-5792 path: encode batched calls via 7702 and submit one on-chain transaction. */
export function* executeAtomicBatchedSwap(params: ExecuteAtomicBatchedSwapParams): SagaIterator<{
  hash: string
  batchId: string
}> {
  const {
    account,
    chainId,
    batchedTxRequests,
    typeInfo,
    analytics,
    txId,
    submitViaPrivateRpc,
    userSubmissionTimestampMs,
  } = params

  const { requestId: encodedRequestId, encoded: encodedTransaction } = yield* call(
    fetchWalletEncoding7702,
    {
      calls: batchedTxRequests,
      smartContractDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
      walletAddress: account.address as WalletEncode7702RequestBody['walletAddress'],
    } as WalletEncode7702RequestBody,
  )

  const batchId = generateBatchId()
  const options: TransactionOptions = {
    request: encodedTransaction,
    submitViaPrivateRpc,
    userSubmissionTimestampMs,
  }
  const executeTransactionParams: ExecuteTransactionParams = {
    txId,
    chainId,
    account,
    options,
    typeInfo,
    analytics,
    transactionOriginType: TransactionOriginType.Internal,
  }

  const { transactionResponse } = yield* call(executeTransaction, executeTransactionParams)

  yield* put(
    addBatchedTransaction({
      batchId,
      txHashes: [transactionResponse.hash],
      requestId: encodedRequestId,
      chainId,
      atomic: true,
    }),
  )

  return { hash: transactionResponse.hash, batchId }
}
