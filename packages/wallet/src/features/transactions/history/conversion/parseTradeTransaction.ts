/**
 * Parses trade transactions (swap, wrap, NFT↔token, NFT↔NFT) from GraphQL asset activity.
 * Refactored (MOB-203) into small functions to keep complexity low.
 */

import { BigNumber } from '@ethersproject/bignumber'
import {
  TokenStandard,
  TransactionDirection,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import {
  ConfirmedSwapTransactionInfo,
  NFTSummaryInfo,
  NFTTradeTransactionInfo,
  NFTTradeType,
  TransactionDetailsType,
  TransactionListQueryResponse,
  TransactionType,
  WrapTransactionInfo,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { buildCurrencyId, buildNativeCurrencyId, buildWrappedNativeCurrencyId } from 'uniswap/src/utils/currencyId'
import {
  deriveCurrencyAmountFromAssetResponse,
  parseUSDValueFromAssetChange,
} from 'wallet/src/features/transactions/history/utils'

type TransferAssetChange = Extract<
  NonNullable<
    Extract<
      NonNullable<TransactionListQueryResponse>['details'],
      { __typename?: 'TransactionDetails' | undefined }
    >['assetChanges']
  >[0],
  { __typename: 'TokenTransfer' | 'NftTransfer' }
>

type NftTransferChange = Extract<TransferAssetChange, { __typename: 'NftTransfer' }>
type TokenTransferChange = Extract<TransferAssetChange, { __typename: 'TokenTransfer' }>

/** MOB-236: Log NFT-only swaps for monitoring (e.g. analytics can hook here). */
function reportNftOnlySwap(transactionId: string): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    // eslint-disable-next-line no-console
    console.warn('[MOB-236] NFT-only swap detected (now supported)', { transactionId })
  }
}

function getTransferAssetChanges(
  transaction: NonNullable<TransactionListQueryResponse>,
): TransferAssetChange[] {
  if (transaction?.details?.__typename !== TransactionDetailsType.Transaction) {
    return []
  }
  return (
    transaction.details.assetChanges?.filter(
      (t): t is TransferAssetChange =>
        t?.__typename === 'TokenTransfer' || t?.__typename === 'NftTransfer',
    ) ?? []
  )
}

function getSentReceivedRefund(
  txAssetChanges: TransferAssetChange[],
  sent: TransferAssetChange | undefined,
): {
  sent: TransferAssetChange | undefined
  received: TransferAssetChange | undefined
  refund: TokenTransferChange | undefined
} {
  let received: TransferAssetChange | undefined
  let refund: TokenTransferChange | undefined

  for (const t of txAssetChanges) {
    if (t.direction !== TransactionDirection.In) {
      continue
    }
    const isRefundInternalTx =
      t?.__typename === 'TokenTransfer' &&
      sent?.__typename === 'TokenTransfer' &&
      (t as TokenTransferChange).asset.id === sent.asset.id &&
      (t as TokenTransferChange).tokenStandard === TokenStandard.Native
    if (isRefundInternalTx) {
      refund = t as TokenTransferChange
    } else {
      received = t
    }
  }

  return { sent, received, refund }
}

function tryParseWrap(
  sent: TokenTransferChange,
  received: TokenTransferChange,
  chainId: number,
  refund: TokenTransferChange | undefined,
): WrapTransactionInfo | undefined {
  const nativeId = buildNativeCurrencyId(chainId).toLowerCase()
  const wrappedId = buildWrappedNativeCurrencyId(chainId).toLowerCase()

  const inputCurrencyId =
    sent.tokenStandard === TokenStandard.Native
      ? buildNativeCurrencyId(chainId)
      : sent.asset.address
        ? buildCurrencyId(chainId, sent.asset.address)
        : null
  const outputCurrencyId =
    received.tokenStandard === TokenStandard.Native
      ? buildNativeCurrencyId(chainId)
      : received.asset.address
        ? buildCurrencyId(chainId, received.asset.address)
        : null

  if (
    (inputCurrencyId?.toLowerCase() === nativeId && outputCurrencyId?.toLowerCase() === wrappedId) ||
    (inputCurrencyId?.toLowerCase() === wrappedId && outputCurrencyId?.toLowerCase() === nativeId)
  ) {
    let inputCurrencyAmountRaw = deriveCurrencyAmountFromAssetResponse(
      sent.tokenStandard,
      sent.asset.chain,
      sent.asset.address,
      sent.asset.decimals,
      sent.quantity,
    )
    if (refund && refund.tokenStandard === sent.tokenStandard) {
      const refundAmount = deriveCurrencyAmountFromAssetResponse(
        refund.tokenStandard,
        refund.asset.chain,
        refund.asset.address,
        refund.asset.decimals,
        refund.quantity,
      )
      inputCurrencyAmountRaw = BigNumber.from(inputCurrencyAmountRaw).sub(refundAmount).toString()
    }
    if (!outputCurrencyId) {
      return undefined
    }
    return {
      type: TransactionType.Wrap,
      unwrapped: outputCurrencyId.toLowerCase() === nativeId,
      currencyAmountRaw: inputCurrencyAmountRaw,
    }
  }
  return undefined
}

function tryParseTokenSwap(
  sent: TokenTransferChange,
  received: TokenTransferChange,
  chainId: number,
  refund: TokenTransferChange | undefined,
): ConfirmedSwapTransactionInfo | undefined {
  const inputCurrencyId =
    sent.tokenStandard === TokenStandard.Native
      ? buildNativeCurrencyId(chainId)
      : sent.asset.address
        ? buildCurrencyId(chainId, sent.asset.address)
        : null
  const outputCurrencyId =
    received.tokenStandard === TokenStandard.Native
      ? buildNativeCurrencyId(chainId)
      : received.asset.address
        ? buildCurrencyId(chainId, received.asset.address)
        : null

  let inputCurrencyAmountRaw = deriveCurrencyAmountFromAssetResponse(
    sent.tokenStandard,
    sent.asset.chain,
    sent.asset.address,
    sent.asset.decimals,
    sent.quantity,
  )
  if (refund && refund.tokenStandard === sent.tokenStandard) {
    const refundAmount = deriveCurrencyAmountFromAssetResponse(
      refund.tokenStandard,
      refund.asset.chain,
      refund.asset.address,
      refund.asset.decimals,
      refund.quantity,
    )
    inputCurrencyAmountRaw = BigNumber.from(inputCurrencyAmountRaw).sub(refundAmount).toString()
  }

  const outputCurrencyAmountRaw = deriveCurrencyAmountFromAssetResponse(
    received.tokenStandard,
    received.asset.chain,
    received.asset.address,
    received.asset.decimals,
    received.quantity,
  )
  const transactedUSDValue = parseUSDValueFromAssetChange(sent.transactedValue)

  if (!inputCurrencyId || !outputCurrencyId) {
    return undefined
  }

  return {
    type: TransactionType.Swap,
    inputCurrencyId,
    outputCurrencyId,
    transactedUSDValue,
    inputCurrencyAmountRaw,
    outputCurrencyAmountRaw,
  }
}

function buildNftSummaryInfo(nft: NftTransferChange): NFTSummaryInfo | null {
  const name = nft.asset?.name
  const collectionName = nft.asset?.collection?.name
  const imageURL = nft.asset?.image?.url
  const tokenId = nft.asset?.tokenId
  const address = nft.asset.nftContract?.address
  if (!name || !collectionName || !imageURL || !tokenId || !address) {
    return null
  }
  return { name, collectionName, imageURL, tokenId, address }
}

function tryParseNftTokenTrade(
  nftChange: NftTransferChange,
  tokenChange: TokenTransferChange,
  chainId: number,
): NFTTradeTransactionInfo | undefined {
  const nftSummaryInfo = buildNftSummaryInfo(nftChange)
  if (!nftSummaryInfo) {
    return undefined
  }

  const purchaseCurrencyId =
    tokenChange.tokenStandard === TokenStandard.Native
      ? buildNativeCurrencyId(chainId)
      : tokenChange.asset?.address
        ? buildCurrencyId(chainId, tokenChange.asset.address)
        : undefined
  const purchaseCurrencyAmountRaw = deriveCurrencyAmountFromAssetResponse(
    tokenChange.tokenStandard,
    tokenChange.asset.chain,
    tokenChange.asset.address,
    tokenChange.asset.decimals,
    tokenChange.quantity,
  )
  if (!purchaseCurrencyId || !purchaseCurrencyAmountRaw) {
    return undefined
  }

  const tradeType = nftChange.direction === 'IN' ? NFTTradeType.BUY : NFTTradeType.SELL
  const transactedUSDValue = parseUSDValueFromAssetChange(tokenChange.transactedValue)

  return {
    type: TransactionType.NFTTrade,
    tradeType,
    nftSummaryInfo,
    purchaseCurrencyId,
    purchaseCurrencyAmountRaw,
    transactedUSDValue,
  }
}

function tryParseNftOnlyTrade(
  nftIn: NftTransferChange,
  nftOut: NftTransferChange,
  transactionId: string,
): NFTTradeTransactionInfo | undefined {
  reportNftOnlySwap(transactionId)

  const nftSummaryInfo = buildNftSummaryInfo(nftIn)
  const nftOnlyCounterpartySummary = buildNftSummaryInfo(nftOut)
  if (!nftSummaryInfo || !nftOnlyCounterpartySummary) {
    return undefined
  }

  const tradeType = nftIn.direction === 'IN' ? NFTTradeType.BUY : NFTTradeType.SELL

  return {
    type: TransactionType.NFTTrade,
    tradeType,
    nftSummaryInfo,
    nftOnlyCounterpartySummary,
  }
}

export default function parseTradeTransaction(
  transaction: NonNullable<TransactionListQueryResponse>,
): ConfirmedSwapTransactionInfo | NFTTradeTransactionInfo | WrapTransactionInfo | undefined {
  if (transaction?.details?.__typename !== TransactionDetailsType.Transaction) {
    return undefined
  }

  const chainId = fromGraphQLChain(transaction.chain)
  if (!chainId) {
    return undefined
  }

  const txAssetChanges = getTransferAssetChanges(transaction)
  const sent = txAssetChanges.find((t) => t.direction === TransactionDirection.Out)
  const { received, refund } = getSentReceivedRefund(txAssetChanges, sent)

  if (!sent || !received) {
    return undefined
  }

  const onlyERC20 =
    sent.__typename === 'TokenTransfer' && received.__typename === 'TokenTransfer'
  const containsNft = sent.__typename === 'NftTransfer' || received.__typename === 'NftTransfer'
  if (!onlyERC20 && !containsNft) {
    return undefined
  }

  const tokenRefund = refund as TokenTransferChange | undefined

  if (onlyERC20) {
    const sentToken = sent as TokenTransferChange
    const receivedToken = received as TokenTransferChange
    const wrap = tryParseWrap(sentToken, receivedToken, chainId, tokenRefund)
    if (wrap) {
      return wrap
    }
    return tryParseTokenSwap(sentToken, receivedToken, chainId, tokenRefund)
  }

  const nftChange = [received, sent].find((t) => t.__typename === 'NftTransfer') as
    | NftTransferChange
    | undefined
  const tokenChange = [received, sent].find((t) => t.__typename === 'TokenTransfer') as
    | TokenTransferChange
    | undefined

  if (nftChange && tokenChange) {
    return tryParseNftTokenTrade(nftChange, tokenChange, chainId)
  }

  const nftIn = [received, sent].find(
    (t): t is NftTransferChange =>
      t.__typename === 'NftTransfer' && t.direction === TransactionDirection.In,
  ) as NftTransferChange | undefined
  const nftOut = [received, sent].find(
    (t): t is NftTransferChange =>
      t.__typename === 'NftTransfer' && t.direction === TransactionDirection.Out,
  ) as NftTransferChange | undefined
  if (!nftIn || !nftOut) {
    return undefined
  }
  const txId = transaction.details?.id ?? transaction.id ?? 'unknown'
  return tryParseNftOnlyTrade(nftIn, nftOut, txId)
}
