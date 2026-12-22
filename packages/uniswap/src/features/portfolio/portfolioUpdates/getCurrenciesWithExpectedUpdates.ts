import {
  TransactionDetails,
  TransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { CurrencyId } from 'uniswap/src/types/currency'
import {
  buildCurrencyId,
  buildNativeCurrencyId,
  buildWrappedNativeCurrencyId,
} from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'

// based on transaction data, determine which currencies we expect to see a balance update on
export function getCurrenciesWithExpectedUpdates(
  transaction: TransactionDetails,
): Set<CurrencyId> | undefined {
  const currenciesWithBalToUpdate: Set<CurrencyId> = new Set()
  const txChainId = transaction.chainId

  // All txs besides FOR at least use gas so check for update of gas token
  currenciesWithBalToUpdate.add(buildNativeCurrencyId(txChainId))

  switch (transaction.typeInfo?.type) {
    case TransactionType.Swap:
    case TransactionType.Bridge:
    case TransactionType.Liquidity:
      currenciesWithBalToUpdate.add(transaction.typeInfo.inputCurrencyId.toLowerCase())
      currenciesWithBalToUpdate.add(transaction.typeInfo.outputCurrencyId.toLowerCase())
      break
    case TransactionType.Send:
      currenciesWithBalToUpdate.add(
        buildCurrencyId(txChainId, transaction.typeInfo.tokenAddress).toLowerCase(),
      )
      break
    case TransactionType.Wrap:
      currenciesWithBalToUpdate.add(buildWrappedNativeCurrencyId(txChainId))
      break
    case TransactionType.Approve:
      if ('tokenAddress' in transaction.typeInfo && transaction.typeInfo.tokenAddress) {
        currenciesWithBalToUpdate.add(
          buildCurrencyId(txChainId, transaction.typeInfo.tokenAddress).toLowerCase(),
        )
      }
      break
    case TransactionType.WebOnly: {
      const web = transaction.typeInfo as { webType?: number; tokenAddress?: string }
      // webType 0 === APPROVAL (see apps/web WebTransactionType.APPROVAL)
      if (web.webType === 0 && web.tokenAddress) {
        currenciesWithBalToUpdate.add(buildCurrencyId(txChainId, web.tokenAddress).toLowerCase())
      }
      break
    }
    case TransactionType.LocalOnRamp:
    case TransactionType.LocalOffRamp:
      // Local on/off-ramp placeholders only affect gas; we already added native currency above.
      // No additional currency ids to track, but treat as handled to avoid noisy \"Unhandled transaction type\" logs.
      break
    case TransactionType.OnRampPurchase:
    case TransactionType.OnRampTransfer:
    case TransactionType.OffRampSale:
      currenciesWithBalToUpdate.add(
        buildCurrencyId(txChainId, transaction.typeInfo.destinationTokenAddress).toLowerCase(),
      )
      break
    default:
      getLogger().info(
        'getCurrenciesWithExpectedUpdates.ts',
        'getCurrenciesWithExpectedUpdates',
        'Unhandled transaction type',
        {
          type: transaction.typeInfo?.type,
          info: JSON.stringify(transaction.typeInfo),
        },
      )
      break
  }

  return currenciesWithBalToUpdate
}
