import { OffRampTransactionDetails } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import {
  OffRampSaleInfo,
  TransactionDetailsType,
  TransactionListQueryResponse,
  TransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { getAddressFromAsset } from 'wallet/src/features/transactions/history/utils'

/**
 * Parses GraphQL OffRampTransactionDetails into OffRampSaleInfo.
 * OffRamp = selling crypto for fiat; token/amount = crypto sold, destinationCurrency/destinationAmount = fiat received.
 */
export default function parseOffRampTransaction(
  transaction: NonNullable<TransactionListQueryResponse>,
): OffRampSaleInfo | undefined {
  if (transaction.details.__typename !== TransactionDetailsType.OffRamp) {
    return undefined
  }

  const change = (transaction.details as OffRampTransactionDetails).offRampTransfer
  if (!change?.__typename || change.__typename !== 'OffRampTransfer') {
    return undefined
  }

  const tokenSymbol = change.token?.symbol
  const tokenAddress = getAddressFromAsset({
    tokenStandard: change.tokenStandard,
    chain: change.token?.chain,
    address: change.token?.address,
  })

  const chainId = fromGraphQLChain(change.token?.chain)

  if (!tokenSymbol || !tokenAddress || !chainId) {
    return undefined
  }

  const sp = change.serviceProvider
  return {
    type: TransactionType.OffRampSale,
    id: change.transactionReferenceId,
    destinationTokenSymbol: tokenSymbol,
    destinationTokenAddress: tokenAddress,
    destinationTokenAmount: change.amount,
    sourceCurrency: change.destinationCurrency ?? 'USD',
    sourceAmount: change.destinationAmount,
    serviceProvider: {
      id: sp?.id ?? sp?.serviceProvider ?? '',
      name: sp?.name ?? '',
      url: sp?.url ?? '',
      logoLightUrl: sp?.logoLightUrl ?? '',
      logoDarkUrl: sp?.logoDarkUrl ?? '',
      supportUrl: sp?.supportUrl ?? undefined,
    },
    networkFee: change.networkFee ?? undefined,
    transactionFee: change.transactionFee ?? undefined,
    totalFee: change.totalFee ?? undefined,
  }
}
