import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useDappLastChainId } from 'src/app/features/dapp/hooks'
import { DappRequestContent } from 'src/app/features/dappRequests/DappRequestContent'
import { useDappRequestQueueContext } from 'src/app/features/dappRequests/DappRequestQueueContext'
import { SwapRequestContent } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/SwapRequestContent'
import { DappRequestStoreItemForSendCallsTxn } from 'src/app/features/dappRequests/slice'
import {
  EthSendTransactionRPCActions,
  ParsedCall,
  SendCallsRequest,
  isBatchedSwapRequest,
} from 'src/app/features/dappRequests/types/DappRequestTypes'
import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { useWalletEncode7702Query } from 'uniswap/src/data/apiClients/tradingApi/useWalletEncode7702Query'
import {
  combineSequentialGasFeeResults,
  useSequentialTransactionGasFees,
  useTransactionGasFee,
} from 'uniswap/src/features/gas/hooks'
import { GasFeeResult } from 'uniswap/src/features/gas/types'
import { TransactionType, TransactionTypeInfo } from 'uniswap/src/features/transactions/types/transactionDetails'
import { BatchedRequestDetailsContent } from 'wallet/src/components/BatchedTransactions/BatchedTransactionDetails'
import {
  shouldSendWalletCallsSequentially,
  transactionRequestsToEthTransactions,
  transformCallsToTransactionRequests,
} from 'wallet/src/features/batchedTransactions/utils'
import { useActiveAccountAddressWithThrow } from 'wallet/src/features/wallet/hooks'

interface SendCallsRequestContentProps {
  dappRequest: SendCallsRequest
  transactionGasFeeResult: GasFeeResult
  /** True when the dApp sent calls but none survived validation (invalid params / hex). */
  callsAreUnencodable?: boolean
  onConfirm: (transactionTypeInfo?: TransactionTypeInfo) => Promise<void>
  onCancel: () => Promise<void>
}

function SendCallsRequestContent({
  dappRequest,
  transactionGasFeeResult,
  callsAreUnencodable,
  onConfirm,
  onCancel,
}: SendCallsRequestContentProps): JSX.Element {
  const { t } = useTranslation()
  const { dappUrl } = useDappRequestQueueContext()
  const chainId = useDappLastChainId(dappUrl)

  return (
    <DappRequestContent
      chainId={chainId}
      confirmText={t('common.button.confirm')}
      title={t('dapp.request.base.title')}
      transactionGasFeeResult={transactionGasFeeResult}
      showNetworkCost
      disableConfirm={
        !!callsAreUnencodable ||
        !transactionGasFeeResult.value ||
        transactionGasFeeResult.isLoading ||
        !!transactionGasFeeResult.error
      }
      onCancel={onCancel}
      onConfirm={() => onConfirm()}
      contentHorizontalPadding="$none"
    >
      <BatchedRequestDetailsContent calls={dappRequest.calls} chainId={chainId} />
    </DappRequestContent>
  )
}

export function SendCallsRequestHandler({ request }: { request: DappRequestStoreItemForSendCallsTxn }): JSX.Element {
  const { dappUrl, onConfirm, onCancel } = useDappRequestQueueContext()
  const chainId = useDappLastChainId(dappUrl)

  const activeAccountAddress = useActiveAccountAddressWithThrow()

  const { dappRequest } = request

  const transformedCalls = useMemo(
    () =>
      chainId ? transformCallsToTransactionRequests(dappRequest.calls, chainId, activeAccountAddress) : [],
    [activeAccountAddress, chainId, dappRequest.calls],
  )

  const callsAreUnencodable = useMemo(
    () => Boolean(chainId) && dappRequest.calls.length > 0 && transformedCalls.length === 0,
    [chainId, dappRequest.calls.length, transformedCalls.length],
  )

  const useSequentialSend =
    !isBatchedSwapRequest(dappRequest) &&
    shouldSendWalletCallsSequentially(dappRequest.atomicRequired, transformedCalls.length)

  const parsedSwapCalldata = useMemo(() => {
    return isBatchedSwapRequest(dappRequest)
      ? dappRequest.calls
          .filter((call): call is ParsedCall => 'parsedCalldata' in call)
          .find((call) => call.contractInteractions === EthSendTransactionRPCActions.Swap)?.parsedCalldata
      : undefined
  }, [dappRequest])

  const { data: encoded7702data } = useWalletEncode7702Query({
    enabled: !!chainId && !useSequentialSend,
    params: {
      calls: transformedCalls,
      smartContractDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
      // @ts-ignore - walletAddress is needed for the API but not in the type yet
      // TODO: remove this once the API is updated
      // https://linear.app/uniswap/issue/API-1050/add-missing-walletaddress-field-to-api-endpoint-types-json
      walletAddress: activeAccountAddress,
    },
  })

  const encodedTransaction = encoded7702data?.encoded
  const encodedRequestId = encoded7702data?.requestId

  const sequentialGasFeeResults = useSequentialTransactionGasFees(
    useSequentialSend ? transformedCalls : undefined,
    !useSequentialSend,
    PollingInterval.LightningMcQueen,
  )

  const formattedTxnForGasQueryBundled = useMemo(
    () => ({
      chainId,
      ...encodedTransaction,
    }),
    [chainId, encodedTransaction],
  )

  const bundledGasFeeResult = useTransactionGasFee(
    formattedTxnForGasQueryBundled,
    useSequentialSend || !formattedTxnForGasQueryBundled.to,
    PollingInterval.LightningMcQueen,
  )

  const transactionGasFeeResult = useMemo(
    () =>
      useSequentialSend ? combineSequentialGasFeeResults(sequentialGasFeeResults) : bundledGasFeeResult,
    [bundledGasFeeResult, sequentialGasFeeResults, useSequentialSend],
  )

  const onConfirmRequest = useCallback(async () => {
    const transactionTypeInfo: TransactionTypeInfo = useSequentialSend
      ? {
          type: TransactionType.SendCalls,
          sequentialEthTransactions: transactionRequestsToEthTransactions(transformedCalls),
          encodedRequestId: `seq:${dappRequest.id ?? 'batch'}`,
          sequentialGasFees: sequentialGasFeeResults,
        }
      : {
          type: TransactionType.SendCalls,
          encodedTransaction,
          encodedRequestId,
        }
    await onConfirm(request, transactionTypeInfo)
  }, [
    dappRequest.id,
    encodedRequestId,
    encodedTransaction,
    onConfirm,
    request,
    sequentialGasFeeResults,
    transformedCalls,
    useSequentialSend,
  ])

  const onCancelRequest = useCallback(async () => {
    await onCancel(request)
  }, [onCancel, request])

  return parsedSwapCalldata ? (
    <SwapRequestContent
      parsedCalldata={parsedSwapCalldata}
      transactionGasFeeResult={transactionGasFeeResult}
      callsAreUnencodable={callsAreUnencodable}
      onCancel={onCancelRequest}
      onConfirm={onConfirmRequest}
    />
  ) : (
    <SendCallsRequestContent
      dappRequest={dappRequest}
      transactionGasFeeResult={transactionGasFeeResult}
      callsAreUnencodable={callsAreUnencodable}
      onCancel={onCancelRequest}
      onConfirm={onConfirmRequest}
    />
  )
}
