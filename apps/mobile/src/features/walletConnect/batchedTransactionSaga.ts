import { getInternalError, getSdkError } from '@walletconnect/utils'
import * as walletConnectClient from 'src/features/walletConnect/walletConnectClient'
import { WalletSendCallsRequest, addRequest } from 'src/features/walletConnect/walletConnectSlice'
import { call, put } from 'typed-redux-saga'
import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { fetchWalletEncoding7702 } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import type { WalletEncode7702RequestBody } from 'uniswap/src/data/tradingApi/__generated__'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { getLogger } from 'utilities/src/logger/logger'
import {
  getCallsStatusHelper,
  isBatchStatusFinalized,
} from 'wallet/src/features/batchedTransactions/eip5792Utils'
import { removeBatchedTransaction } from 'wallet/src/features/batchedTransactions/slice'
import {
  shouldSendWalletCallsSequentially,
  transactionRequestsToEthTransactions,
  transformCallsToTransactionRequests,
} from 'wallet/src/features/batchedTransactions/utils'
import { CapabilitySchema } from 'wallet/src/features/dappRequests/types'

/**
 * Checks if EIP-5792 methods are enabled via feature flag
 * @returns Boolean indicating if EIP-5792 methods are enabled
 */
function isEip5792MethodsEnabled(): boolean {
  return getFeatureFlag(FeatureFlags.Eip5792Methods) ?? false
}

/**
 * Responds to a WalletConnect session request with an error
 * @param topic WalletConnect session topic
 * @param requestId ID of the request to respond to
 * @param error Error object containing message and code
 */
function* respondWithError(
  topic: string,
  requestId: number,
  error: { message: string; code: number },
) {
  yield* call(
    [walletConnectClient.wcWeb3Wallet, walletConnectClient.wcWeb3Wallet.respondSessionRequest],
    {
      topic,
      response: {
        id: requestId,
        jsonrpc: '2.0',
        error,
      },
    },
  )
}

/**
 * Handles the WalletConnect request to get the status of a batch of calls
 * @param topic WalletConnect session topic
 * @param requestId ID of the request
 * @param batchId ID of the batch to check status for
 * @param accountAddress Address of the account making the request
 */
export function* handleGetCallsStatus(
  topic: string,
  requestId: number,
  batchId: string,
  accountAddress: string,
) {
  const eip5792MethodsEnabled = isEip5792MethodsEnabled()

  if (!eip5792MethodsEnabled) {
    yield* respondWithError(topic, requestId, getSdkError('WC_METHOD_UNSUPPORTED'))
    return
  }

  const { data, error } = yield* call(getCallsStatusHelper, batchId, accountAddress)

  if (error || !data) {
    yield* respondWithError(topic, requestId, getInternalError('MISSING_OR_INVALID', error))
    return
  }

  yield* call(
    [walletConnectClient.wcWeb3Wallet, walletConnectClient.wcWeb3Wallet.respondSessionRequest],
    {
      topic,
      response: {
        id: requestId,
        jsonrpc: '2.0',
        result: data,
      },
    },
  )

  if (isBatchStatusFinalized(data.status)) {
    yield* put(removeBatchedTransaction(batchId))
  }
}

/**
 * Handles the WalletConnect request to send a batch of calls
 * @param topic WalletConnect session topic
 * @param requestId ID of the request
 * @param request The WalletSendCallsRequest object containing call data
 */
export function* handleSendCalls(
  topic: string,
  requestId: number,
  request: WalletSendCallsRequest,
) {
  const eip5792MethodsEnabled = isEip5792MethodsEnabled()

  if (!eip5792MethodsEnabled) {
    yield* respondWithError(topic, requestId, getSdkError('WC_METHOD_UNSUPPORTED'))
    return
  }

  try {
    const transformedCalls = transformCallsToTransactionRequests(
      request.calls,
      request.chainId,
      request.account as Address,
    )

    if (request.calls.length > 0 && transformedCalls.length === 0) {
      yield* respondWithError(
        topic,
        requestId,
        getInternalError(
          'MISSING_OR_INVALID',
          'No valid calls after EIP-5792 validation (invalid chain, to, or hex).',
        ),
      )
      return
    }

    if (shouldSendWalletCallsSequentially(request.atomicRequired, transformedCalls.length)) {
      const encodedRequestId = `seq:${request.id}`
      const sequentialRequest = {
        ...request,
        encodedRequestId,
        sequentialEthTransactions: transactionRequestsToEthTransactions(transformedCalls),
      }
      yield* put(addRequest(sequentialRequest))
      return
    }

    const { requestId: encodedRequestId, encoded: encodedTransaction } = yield* call(
      fetchWalletEncoding7702,
      {
        calls: transformedCalls,
        smartContractDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
        // WalletEncode7702RequestBody.walletAddress is typed as `0x${string}`; `request.account`
        // is already a checksummed address string, so we assert the more specific type here.
        walletAddress: request.account as WalletEncode7702RequestBody['walletAddress'],
      } as WalletEncode7702RequestBody,
    )

    const requestWithEncodedTransaction = {
      ...request,
      encodedRequestId,
      encodedTransaction,
    }

    yield* put(addRequest(requestWithEncodedTransaction))
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'batchTransactionSaga', function: 'handleSendCalls' },
    })
    yield* respondWithError(topic, requestId, getSdkError('USER_REJECTED'))
  }
}

/**
 * Handles the WalletConnect request to get capabilities for an account
 * @param topic WalletConnect session topic
 * @param requestId ID of the request
 * @param accountAddress Address of the connected account
 * @param requestedAccount Address of the account capabilities are being requested for
 */
export function* handleGetCapabilities(
  topic: string,
  requestId: number,
  accountAddress: string,
  requestedAccount: string,
) {
  const eip5792MethodsEnabled = isEip5792MethodsEnabled()

  if (!eip5792MethodsEnabled) {
    yield* respondWithError(topic, requestId, getSdkError('WC_METHOD_UNSUPPORTED'))
    return
  }

  if (requestedAccount.toLowerCase() !== accountAddress.toLowerCase()) {
    yield* respondWithError(topic, requestId, getSdkError('UNAUTHORIZED_METHOD'))
    return
  }

  // Mirror extension behavior: report atomic support as a capability on all chains in the session.
  const session = walletConnectClient.wcWeb3Wallet.getActiveSessions()[topic]
  const allChains: string[] = Object.values(session?.namespaces ?? {})
    .flatMap((ns) => ns.chains ?? [])
    .map((id) => id && id.split(':')[1])
    // Narrow away undefined to satisfy the index type.
    .filter((id): id is string => typeof id === 'string' && id.length > 0)

  const capabilities: Record<string, ReturnType<typeof CapabilitySchema.parse>> = {}
  for (const chainId of allChains) {
    // WalletConnect chain ids are already hex (e.g. "eip155:0x1"); here we keep the chain id string as-is.
    capabilities[chainId] = CapabilitySchema.parse({ status: 'supported', optional: false })
  }

  yield* call(
    [walletConnectClient.wcWeb3Wallet, walletConnectClient.wcWeb3Wallet.respondSessionRequest],
    {
      topic,
      response: {
        id: requestId,
        jsonrpc: '2.0',
        result: capabilities,
      },
    },
  )
}
