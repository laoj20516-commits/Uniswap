/* eslint-disable max-lines */
import { Provider, TransactionResponse } from '@ethersproject/providers'
import { providerErrors, rpcErrors, serializeError } from '@metamask/rpc-errors'
import { createSearchParams } from 'react-router-dom'
import { changeChain } from 'src/app/features/dapp/changeChain'
import { DappInfo, dappStore } from 'src/app/features/dapp/store'
import { getActiveConnectedAccount } from 'src/app/features/dapp/utils'
import {
  addRequest,
  confirmRequest,
  confirmRequestNoDappInfo,
  rejectRequest,
} from 'src/app/features/dappRequests/actions'
import type {
  DappRequestNoDappInfo,
  DappRequestRejectParams,
  DappRequestWithDappInfo,
  SenderTabInfo,
} from 'src/app/features/dappRequests/shared'
import { dappRequestActions, selectIsRequestConfirming } from 'src/app/features/dappRequests/slice'
import {
  BaseSendTransactionRequest,
  ChangeChainRequest,
  ErrorResponse,
  GetCallsStatusRequest,
  GetCallsStatusResponse,
  GetCapabilitiesRequest,
  GetCapabilitiesResponse,
  ParsedCall,
  SendCallsRequest,
  SendCallsResponse,
  SendTransactionResponse,
  SignMessageRequest,
  SignMessageResponse,
  SignTypedDataRequest,
  SignTypedDataResponse,
  UniswapOpenSidebarRequest,
  UniswapOpenSidebarResponse,
} from 'src/app/features/dappRequests/types/DappRequestTypes'
import { HexadecimalNumberSchema } from 'src/app/features/dappRequests/types/utilityTypes'
import { isWalletUnlocked } from 'src/app/hooks/useIsWalletUnlocked'
import { AppRoutes, HomeQueryParams } from 'src/app/navigation/constants'
import { navigate } from 'src/app/navigation/state'
import { dappResponseMessageChannel } from 'src/background/messagePassing/messageChannels'
import getCalldataInfoFromTransaction from 'src/background/utils/getCalldataInfoFromTransaction'
import { call, put, select, take } from 'typed-redux-saga'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { hexadecimalStringToInt, toSupportedChainId } from 'uniswap/src/features/chains/utils'
import { DappRequestType, DappResponseType } from 'uniswap/src/features/dappRequests/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { pushNotification } from 'uniswap/src/features/notifications/slice'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import {
  TransactionOriginType,
  TransactionType,
  TransactionTypeInfo,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { extractBaseUrl } from 'utilities/src/format/urls'
import { getLogger } from 'utilities/src/logger/logger'
import { getCallsStatusHelper, isBatchStatusFinalized } from 'wallet/src/features/batchedTransactions/eip5792Utils'
import { addBatchedTransaction, removeBatchedTransaction } from 'wallet/src/features/batchedTransactions/slice'
import { generateBatchId } from 'wallet/src/features/batchedTransactions/utils'
import { Call } from 'wallet/src/features/dappRequests/types'
import { formatExternalTxnWithGasEstimates } from 'wallet/src/features/gas/formatExternalTxnWithGasEstimates'
import {
  ExecuteTransactionParams,
  executeTransaction,
} from 'wallet/src/features/transactions/executeTransaction/executeTransactionSaga'
import { getProvider, getSignerManager } from 'wallet/src/features/wallet/context'
import { selectActiveAccount } from 'wallet/src/features/wallet/selectors'
import { signMessage, signTypedDataMessage } from 'wallet/src/features/wallet/signing/signing'

export function isDappRequestWithDappInfo(
  request: DappRequestNoDappInfo | DappRequestWithDappInfo,
): request is DappRequestWithDappInfo {
  return 'dappInfo' in request && Boolean(request.dappInfo)
}

export function* dappRequestWatcher() {
  while (true) {
    const { payload, type } = yield* take(addRequest)

    if (type === addRequest.type) {
      yield* call(handleRequest, payload)
    }
  }
}

const ACCOUNT_REQUEST_TYPES = [DappRequestType.RequestAccount, DappRequestType.RequestPermissions]
const ACCOUNT_INFO_TYPES = [DappRequestType.GetChainId, DappRequestType.GetAccount]

/**
 * Handles a request from a dApp.
 * If it is account-specific, get the active account and add it to the request
 * @param requestParams DappRequest and senderTabInfo (required for sending response)
 * i think remove all the checks from here and push to later.
 */
// eslint-disable-next-line complexity
function* handleRequest(requestParams: DappRequestNoDappInfo) {
  if (
    requestParams.dappRequest.type === DappRequestType.SendCalls ||
    requestParams.dappRequest.type === DappRequestType.GetCallsStatus ||
    requestParams.dappRequest.type === DappRequestType.GetCapabilities
  ) {
    const eip5792MethodsEnabled = getFeatureFlag(FeatureFlags.Eip5792Methods) ?? false
    if (!eip5792MethodsEnabled) {
      const response: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(rpcErrors.methodNotSupported()),
          requestId: requestParams.dappRequest.requestId,
        },
        senderTabInfo: requestParams.senderTabInfo,
      }
      yield* put(rejectRequest(response))
      return
    }
  }

  if (requestParams.dappRequest.type === DappRequestType.UniswapOpenSidebar) {
    // We can auto-confirm these requests since they are only for navigating to a certain tab
    // At this point the sidebar is already open
    yield* call(handleConfirmRequestNoDappInfo, requestParams)
    return
  }
  const activeAccount = yield* select(selectActiveAccount)
  if (!activeAccount) {
    const response: DappRequestRejectParams = {
      errorResponse: {
        type: DappResponseType.ErrorResponse,
        error: serializeError(providerErrors.unauthorized()),
        requestId: requestParams.dappRequest.requestId,
      },
      senderTabInfo: requestParams.senderTabInfo,
    }
    yield* put(rejectRequest(response))
    return
  }

  const dappUrl = extractBaseUrl(requestParams.senderTabInfo.url)
  const dappInfo = yield* call(dappStore.getDappInfo, dappUrl)

  const isConnectedToDapp = dappInfo && dappInfo.connectedAccounts?.length > 0

  if (!isConnectedToDapp) {
    if (requestParams.dappRequest.type === DappRequestType.GetChainId) {
      // Allows for eth_chainId for unconnected dapps to advance connection steps
      yield* put(confirmRequestNoDappInfo(requestParams))
    } else if (!ACCOUNT_REQUEST_TYPES.includes(requestParams.dappRequest.type)) {
      // Otherwise, only allows for accounts requests to be handled until connection is confirmed
      // EXT-359: surface a visible warning instead of silently failing.
      yield* put(
        pushNotification({
          type: AppNotificationType.Error,
          errorMessage: 'Active account is not connected to this dapp. Please connect before continuing.',
        }),
      )

      const response: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(providerErrors.unauthorized()),
          requestId: requestParams.dappRequest.requestId,
        },
        senderTabInfo: requestParams.senderTabInfo,
      }
      yield* put(rejectRequest(response))
      return
    }
  }

  // Automatically confirm change chain requests if supported
  if (requestParams.dappRequest.type === DappRequestType.ChangeChain) {
    const chainId = toSupportedChainId(hexadecimalStringToInt(requestParams.dappRequest.chainId))
    if (chainId) {
      if (dappInfo) {
        yield* call(handleConfirmRequestWithDappInfo, { ...requestParams, dappInfo })
      } else {
        yield* call(handleConfirmRequestNoDappInfo, requestParams)
      }
      if (isWalletUnlocked) {
        yield* put(
          pushNotification({
            type: AppNotificationType.NetworkChanged,
            chainId,
          }),
        )
      }
    } else {
      const response: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(
            providerErrors.custom({
              code: 4902,
              message: 'Uniswap Wallet does not support switching to this chain.',
            }),
          ),
          requestId: requestParams.dappRequest.requestId,
        },
        senderTabInfo: requestParams.senderTabInfo,
      }
      if (isWalletUnlocked) {
        yield* put(
          pushNotification({
            type: AppNotificationType.NotSupportedNetwork,
          }),
        )
      }
      yield* put(rejectRequest(response))
      return
    }
  }

  if (requestParams.dappRequest.type === DappRequestType.SignTypedData) {
    try {
      const typedData = requestParams.dappRequest.typedData
      const parsedChainId = JSON.parse(typedData)?.domain?.chainId
      const formattedChainId = HexadecimalNumberSchema.parse(parsedChainId)
      const chainId = toSupportedChainId(formattedChainId)

      if (dappInfo?.lastChainId !== chainId) {
        throw new Error('Chain ID on message does not match the chain ID set on the extension.')
      }
    } catch (error) {
      getLogger().error(error, { tags: { file: 'saga.ts', function: 'handleRequest' } })
      const response: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(
            providerErrors.custom({
              code: 4902,
              message:
                error instanceof Error
                  ? error.message
                  : 'Chain ID on message from dApp is missing or does not match the chain ID set on the extension.',
            }),
          ),
          requestId: requestParams.dappRequest.requestId,
        },
        senderTabInfo: requestParams.senderTabInfo,
      }
      yield* put(rejectRequest(response))
    }
  }

  if (requestParams.dappRequest.type === DappRequestType.SendCalls) {
    try {
      const parsedChainId = requestParams.dappRequest.chainId
      const formattedChainId = HexadecimalNumberSchema.parse(parsedChainId)
      const chainId = toSupportedChainId(formattedChainId)

      if (dappInfo?.lastChainId !== chainId) {
        throw new Error('Chain ID on message does not match the chain ID set on the extension.')
      }

      const parsedCalls = requestParams.dappRequest.calls.map((call): Call | ParsedCall => ({
        ...call,
        ...(call.data ? getCalldataInfoFromTransaction(call.data, call.to, chainId) : {}),
      }))

      const parsedRequestParams = {
        ...requestParams,
        dappRequest: { ...requestParams.dappRequest, calls: parsedCalls },
      }

      yield* put(
        dappRequestActions.add({
          ...parsedRequestParams,
          dappInfo,
        }),
      )
      return
    } catch (error) {
      getLogger().error(error, { tags: { file: 'saga.ts', function: 'handleRequest' } })
      const response: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(
            providerErrors.custom({
              code: 4902,
              message:
                error instanceof Error
                  ? error.message
                  : 'Chain ID on message from dApp is missing or does not match the chain ID set on the extension.',
            }),
          ),
          requestId: requestParams.dappRequest.requestId,
        },
        senderTabInfo: requestParams.senderTabInfo,
      }
      yield* put(rejectRequest(response))
    }
  }

  const shouldAutoConfirmRequest =
    dappInfo &&
    isConnectedToDapp &&
    (ACCOUNT_REQUEST_TYPES.includes(requestParams.dappRequest.type) ||
      ACCOUNT_INFO_TYPES.includes(requestParams.dappRequest.type) ||
      requestParams.dappRequest.type === DappRequestType.RevokePermissions ||
      requestParams.dappRequest.type === DappRequestType.GetCallsStatus ||
      requestParams.dappRequest.type === DappRequestType.GetCapabilities)

  if (shouldAutoConfirmRequest) {
    yield* call(handleConfirmRequestWithDappInfo, { ...requestParams, dappInfo })
  } else {
    yield* put(
      dappRequestActions.add({
        ...requestParams,
        dappInfo,
      }),
    )
  }
}

export function* handleSendTransaction(
  request: BaseSendTransactionRequest,
  { id }: SenderTabInfo,
  dappInfo: DappInfo,
  transactionTypeInfo?: TransactionTypeInfo,
) {
  const transactionRequest = request.transaction
  const { lastChainId, activeConnectedAddress, connectedAccounts } = dappInfo
  const account = getActiveConnectedAccount(connectedAccounts, activeConnectedAddress)
  const chainId = toSupportedChainId(request.transaction.chainId)
  if (request.transaction.chainId && chainId) {
    if (lastChainId !== chainId) {
      throw new Error(`Mismatched chainId - expected active chain: ${lastChainId}, received: ${chainId}`)
    }
  }

  const provider = yield* call(getProvider, lastChainId)

  const sendTransactionParams: ExecuteTransactionParams = {
    chainId: lastChainId,
    account,
    options: { request: transactionRequest },
    typeInfo: transactionTypeInfo ?? {
      type: TransactionType.Unknown,
      dappInfo: {
        name: dappInfo.displayName,
        address: request.transaction.to,
        icon: dappInfo.iconUrl,
      },
    },
    transactionOriginType: TransactionOriginType.External,
  }

  const { transactionResponse } = yield* call(executeTransaction, sendTransactionParams)

  // Trigger a pending transaction notification after we send the transaction to chain
  yield* put(
    pushNotification({
      type: AppNotificationType.TransactionPending,
      chainId: lastChainId,
    }),
  )

  // do not block on this function call since it should happen in parallel
  // eslint-disable-next-line @typescript-eslint/no-floating-promises
  onTransactionSentToChain(transactionResponse, provider)

  const response: SendTransactionResponse = {
    type: DappResponseType.SendTransactionResponse,
    transactionResponse,
    requestId: request.requestId,
  }
  yield* call(dappResponseMessageChannel.sendMessageToTab, id, response)
}

// EXT-976: Fire a lightweight Chrome notification when the tx is mined.
async function onTransactionSentToChain(transactionResponse: TransactionResponse, provider: Provider): Promise<void> {
  try {
    // Listen for transaction receipt (1 confirmation)
    const receipt = await provider.waitForTransaction(transactionResponse.hash, 1)

    // EVM receipts use 1 for success, 0 for failure
    if (receipt.status === 1 && chrome?.notifications?.create) {
      chrome.notifications.create({
        type: 'basic',
        // Fallback to default extension icon; Chrome will resolve this relative to the extension root.
        iconUrl: 'icons/icon-128.png',
        title: 'Transaction successful',
        message: `Transaction ${transactionResponse.hash} was successful`,
      })
    }
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'dappRequestSaga', function: 'onTransactionSentToChain' },
      extra: { hash: transactionResponse.hash },
    })
  }
}

export function* changeChainSaga(request: ChangeChainRequest, { id, url }: SenderTabInfo) {
  const updatedChainId = toSupportedChainId(hexadecimalStringToInt(request.chainId))
  const provider = updatedChainId ? yield* call(getProvider, updatedChainId) : undefined
  const dappUrl = extractBaseUrl(url)
  const activeAccount = yield* select(selectActiveAccount)
  const response = changeChain({
    provider,
    dappUrl,
    updatedChainId,
    requestId: request.requestId,
    activeConnectedAddress: activeAccount?.address,
  })
  yield* call(dappResponseMessageChannel.sendMessageToTab, id, response)
}

export function* handleSignMessage(request: SignMessageRequest, { id }: SenderTabInfo, dappInfo: DappInfo) {
  const { requestId, messageHex } = request
  const { connectedAccounts, activeConnectedAddress } = dappInfo
  const currentAccount = getActiveConnectedAccount(connectedAccounts, activeConnectedAddress)

  const signerManager = yield* call(getSignerManager)
  const provider = yield* call(getProvider, dappInfo.lastChainId)

  const signature = yield* call(signMessage, messageHex, currentAccount, signerManager, provider)

  const response: SignMessageResponse = {
    type: DappResponseType.SignMessageResponse,
    requestId,
    signature,
  }

  yield* call(dappResponseMessageChannel.sendMessageToTab, id, response)
}

export function* handleSignTypedData(
  dappRequest: SignTypedDataRequest,
  senderTabInfo: SenderTabInfo,
  dappInfo: DappInfo,
) {
  try {
    const requestId = dappRequest.requestId
    const typedData = dappRequest.typedData

    // This should already be handled when request is received, but extra check here
    const parsedChainId = JSON.parse(typedData)?.domain?.chainId
    const formattedChainId = HexadecimalNumberSchema.parse(parsedChainId)
    const chainId = toSupportedChainId(formattedChainId)
    if (!chainId) {
      throw new Error(!parsedChainId ? 'Missing domain chainId' : 'Unsupported chainId')
    }

    const { lastChainId, connectedAccounts, activeConnectedAddress } = dappInfo

    if (lastChainId !== chainId) {
      throw new Error(`Mismatched chainId - expected active chain: ${lastChainId}, received: ${chainId}`)
    }

    const currentAccount = getActiveConnectedAccount(connectedAccounts, activeConnectedAddress)
    const signerManager = yield* call(getSignerManager)
    const provider = yield* call(getProvider, lastChainId)

    const signature = yield* call(signTypedDataMessage, typedData, currentAccount, signerManager, provider)

    const response: SignTypedDataResponse = {
      type: DappResponseType.SignTypedDataResponse,
      requestId,
      signature,
    }

    yield* call(dappResponseMessageChannel.sendMessageToTab, senderTabInfo.id, response)
  } catch (error) {
    if (error instanceof Error) {
      const errorParams: DappRequestRejectParams = {
        errorResponse: {
          type: DappResponseType.ErrorResponse,
          error: serializeError(rpcErrors.invalidParams(error.message)),
          requestId: dappRequest.requestId,
        },
        senderTabInfo,
      }
      yield* put(rejectRequest(errorParams))
    }
    getLogger().error(error, {
      tags: {
        file: 'saga.ts',
        function: 'handleSignTypedData',
      },
      extra: {
        dappUrl: senderTabInfo.url,
      },
    })
  }
}

export function* handleUniswapOpenSidebarRequest(request: UniswapOpenSidebarRequest, senderTabInfo: SenderTabInfo) {
  if (request.tab) {
    yield* call(navigate, {
      pathname: AppRoutes.Home,
      search: createSearchParams({
        [HomeQueryParams.Tab]: request.tab,
      }).toString(),
    })
  }
  const response: UniswapOpenSidebarResponse = {
    type: DappResponseType.UniswapOpenSidebarResponse,
    requestId: request.requestId,
  }
  yield* call(dappResponseMessageChannel.sendMessageToTab, senderTabInfo.id, response)
}

/**
 * Handle wallet_getCapabilities request
 * This method returns the capabilities supported by the wallet for specific chains
 */
export function* handleGetCapabilities(request: GetCapabilitiesRequest, senderTabInfo: SenderTabInfo) {
  const activeAccount = yield* select(selectActiveAccount)

  // Wallet address required and must match the active account; otherwise, return empty capabilities.
  const requestedAddress: string | undefined = (request as unknown as { address?: string }).address
  if (!activeAccount || !requestedAddress || requestedAddress.toLowerCase() !== activeAccount.address.toLowerCase()) {
    const emptyResponse: GetCapabilitiesResponse = {
      type: DappResponseType.GetCapabilitiesResponse,
      requestId: request.requestId,
      response: {},
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, senderTabInfo.id, emptyResponse)
    return
  }

  // Derive requested chain IDs from the original WalletGetCapabilitiesRequest shape (if present).
  const rawChainIds: readonly string[] | undefined = (request as unknown as { chainIds?: string[] }).chainIds
  const parsedChainIds =
    rawChainIds?.map((id) => toSupportedChainId(id)).filter((c): c is UniverseChainId => Boolean(c)) ?? undefined

  // If caller specified chain IDs, only return capabilities for those; otherwise default to known supported chains.
  const chains: UniverseChainId[] =
    parsedChainIds && parsedChainIds.length > 0
      ? parsedChainIds
      : [UniverseChainId.Sepolia, UniverseChainId.UnichainSepolia]

  const capabilitiesByChain: GetCapabilitiesResponse['response'] = {}
  for (const chainId of chains) {
    const hexChainId = `0x${chainId.toString(16)}`
    capabilitiesByChain[hexChainId] = {
      atomic: { status: 'supported', optional: false },
    }
  }

  const response: GetCapabilitiesResponse = {
    type: DappResponseType.GetCapabilitiesResponse,
    requestId: request.requestId,
    response: capabilitiesByChain,
  }
  yield* call(dappResponseMessageChannel.sendMessageToTab, senderTabInfo.id, response)
}

/**
 * Handle wallet_sendCalls request
 * This method allows dapps to send a batch of calls to the wallet
 */
export function* handleSendCalls(
  request: SendCallsRequest,
  { id }: SenderTabInfo,
  dappInfo: DappInfo,
  transactionTypeInfo?: TransactionTypeInfo,
) {
  const isSendCallTransaction = transactionTypeInfo?.type === TransactionType.SendCalls
  const sendCallsInfo = isSendCallTransaction ? transactionTypeInfo : undefined
  const sequential = sendCallsInfo?.sequentialEthTransactions
  const encodedTransaction = sendCallsInfo?.encodedTransaction
  const encodedRequestId = sendCallsInfo?.encodedRequestId
  const hasSequential = Boolean(sequential?.length)
  const hasBundled = Boolean(encodedTransaction && encodedRequestId)

  if (!sendCallsInfo || (!hasSequential && !hasBundled)) {
    const errorResponse: ErrorResponse = {
      type: DappResponseType.ErrorResponse,
      error: serializeError(rpcErrors.invalidInput()),
      requestId: request.requestId,
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
    return
  }

  if (hasSequential && !encodedRequestId) {
    const errorResponse: ErrorResponse = {
      type: DappResponseType.ErrorResponse,
      error: serializeError(rpcErrors.invalidInput()),
      requestId: request.requestId,
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
    return
  }

  try {
    const chainId = toSupportedChainId(hexadecimalStringToInt(request.chainId))
    if (!chainId) {
      const errorResponse: ErrorResponse = {
        type: DappResponseType.ErrorResponse,
        error: serializeError(rpcErrors.invalidParams('Invalid chainId')),
        requestId: request.requestId,
      }
      yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
      return
    }

    const activeAccount = yield* select(selectActiveAccount)
    if (!activeAccount) {
      const errorResponse: ErrorResponse = {
        type: DappResponseType.ErrorResponse,
        error: serializeError(rpcErrors.internal('No active account found')),
        requestId: request.requestId,
      }
      yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
      return
    }

    // Generate or use provided batch ID
    const batchId = request.id || generateBatchId()

    if (hasSequential && sequential && encodedRequestId) {
      if (sequential.length === 0) {
        const errorResponse: ErrorResponse = {
          type: DappResponseType.ErrorResponse,
          error: serializeError(rpcErrors.invalidParams('No valid calls to execute for this batch')),
          requestId: request.requestId,
        }
        yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
        return
      }
      const perTxGasFees = sendCallsInfo.sequentialGasFees
      const txHashes: string[] = []
      for (let i = 0; i < sequential.length; i++) {
        const callEthTx = sequential[i]
        const requestPayload = {
          ...callEthTx,
          chainId,
          from: activeAccount.address,
        }
        const gasFeeForTx = perTxGasFees?.[i]
        const requestWithGas =
          gasFeeForTx?.params != null
            ? formatExternalTxnWithGasEstimates({
                transaction: requestPayload,
                gasFeeResult: gasFeeForTx,
              })
            : requestPayload
        const sequentialExecParams: ExecuteTransactionParams = {
          chainId,
          account: activeAccount,
          txId: `${encodedRequestId}:${i}`,
          options: {
            request: requestWithGas,
          },
          typeInfo: {
            type: TransactionType.SendCalls,
            encodedTransaction: callEthTx,
            encodedRequestId,
            dappInfo: {
              name: dappInfo.displayName,
              address: requestWithGas.to ?? '',
              icon: dappInfo.iconUrl,
            },
          },
          transactionOriginType: TransactionOriginType.External,
        }
        const { transactionResponse } = yield* call(executeTransaction, sequentialExecParams)
        txHashes.push(transactionResponse.hash)
      }

      yield* put(
        addBatchedTransaction({
          batchId,
          txHashes,
          requestId: encodedRequestId,
          chainId,
          atomic: false,
        }),
      )
    } else if (encodedTransaction && encodedRequestId) {
      const sendTransactionParams: ExecuteTransactionParams = {
        chainId,
        account: activeAccount,
        typeInfo: {
          type: TransactionType.SendCalls,
          encodedTransaction,
          encodedRequestId,
          dappInfo: {
            name: dappInfo.displayName,
            address: encodedTransaction.to,
            icon: dappInfo.iconUrl,
          },
        },
        options: {
          request: encodedTransaction,
        },
        transactionOriginType: TransactionOriginType.External,
      }

      const { transactionResponse } = yield* call(executeTransaction, sendTransactionParams)

      yield* put(
        addBatchedTransaction({
          batchId,
          txHashes: [transactionResponse.hash],
          requestId: encodedRequestId,
          chainId,
          atomic: true,
        }),
      )
    }

    const response: SendCallsResponse = {
      type: DappResponseType.SendCallsResponse,
      requestId: request.requestId,
      response: {
        id: batchId,
        capabilities: request.capabilities || {},
      },
    }

    yield* call(dappResponseMessageChannel.sendMessageToTab, id, response)
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'dappRequestSaga', function: 'handleSendCalls' },
      extra: { request },
    })

    const errorResponse: ErrorResponse = {
      type: DappResponseType.ErrorResponse,
      error: serializeError(rpcErrors.internal(error instanceof Error ? error.message : 'Failed to send calls')),
      requestId: request.requestId,
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
  }
}

/**
 * Handle wallet_getCallsStatus request
 * This method returns the status of a call batch that was sent via wallet_sendCalls
 */
export function* handleGetCallsStatus(request: GetCallsStatusRequest, { id }: SenderTabInfo, _dappInfo: DappInfo) {
  const activeAccount = yield* select(selectActiveAccount)
  if (!activeAccount) {
    const errorResponse: ErrorResponse = {
      type: DappResponseType.ErrorResponse,
      error: serializeError(rpcErrors.internal('No active account found')),
      requestId: request.requestId,
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
    return
  }

  const { data, error } = yield* call(getCallsStatusHelper, request.batchId, activeAccount.address)

  if (error || !data) {
    const errorResponse: ErrorResponse = {
      type: DappResponseType.ErrorResponse,
      error: serializeError(rpcErrors.invalidParams(error)),
      requestId: request.requestId,
    }
    yield* call(dappResponseMessageChannel.sendMessageToTab, id, errorResponse)
    return
  }

  const response: GetCallsStatusResponse = {
    type: DappResponseType.GetCallsStatusResponse,
    requestId: request.requestId,
    // `data` already validated against GetCallsStatusResultSchema in the wallet layer.
    // Cast here to satisfy the extension-side type, which is derived from the same schema.
    response: data as GetCallsStatusResponse['response'],
  }

  yield* call(dappResponseMessageChannel.sendMessageToTab, id, response)

  // Remove batch from state when finalized so store does not grow unbounded
  if (isBatchStatusFinalized(data.status)) {
    yield* put(removeBatchedTransaction(request.batchId))
  }
}

function* isRequestConfirming(requestId: string) {
  const isConfirming = yield* select(selectIsRequestConfirming, requestId)
  return isConfirming
}

function* handleConfirmRequestWithDappInfo(request: DappRequestWithDappInfo) {
  if (yield* isRequestConfirming(request.dappRequest.requestId)) {
    return
  }
  yield* put(confirmRequest(request))
}

function* handleConfirmRequestNoDappInfo(request: DappRequestNoDappInfo) {
  if (yield* isRequestConfirming(request.dappRequest.requestId)) {
    return
  }
  yield* put(confirmRequestNoDappInfo(request))
}
