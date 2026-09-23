import { BigNumber } from '@ethersproject/bignumber'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import UniswapXBolt from 'assets/svg/bolt.svg'
import StaticRouteIcon from 'assets/svg/static_route.svg'
import { getCurrency } from 'components/AccountDrawer/MiniPortfolio/Activity/getCurrency'
import { getBridgeDescriptor } from 'components/AccountDrawer/MiniPortfolio/Activity/parseRemote'
import { Activity, ActivityMap } from 'components/AccountDrawer/MiniPortfolio/Activity/types'
import {
  CancelledTransactionTitleTable,
  LimitOrderTextTable,
  OrderTextTable,
  getActivityTitle,
} from 'components/AccountDrawer/MiniPortfolio/constants'
import { isOnChainOrder, useAllSignatures } from 'state/signatures/hooks'
import { SignatureDetails, SignatureType } from 'state/signatures/types'
import { useMultichainTransactions } from 'state/transactions/hooks'
import {
  ExactInputSwapTransactionInfo,
  ExactOutputSwapTransactionInfo,
  TransactionDetails,
  TransactionTypeInfo,
  getWebTransactionType,
  isBridgeTransactionInfo,
  WebTransactionType,
} from 'state/transactions/types'
import { isConfirmedTx } from 'state/transactions/utils'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  BridgeTransactionInfo,
  TransactionType as UniswapTransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import i18n from 'uniswap/src/i18n'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { isAddress } from 'utilities/src/addresses'
import { getLogger } from 'utilities/src/logger/logger'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { NumberType, useFormatter } from 'utils/formatNumbers'

type FormatNumberFunctionType = ReturnType<typeof useFormatter>['formatNumber']

/** Build minimal CurrencyInfo from Currency for activity display (logo resolved by UI layer). Exported for tests. */
export function currencyToMinimalCurrencyInfo(currency: Currency | undefined): CurrencyInfo | undefined {
  if (!currency) {
    return undefined
  }
  return {
    currency,
    currencyId: currencyId(currency),
    logoUrl: null,
  }
}

function buildCurrencyDescriptor(
  currencyA: Currency | undefined,
  amtA: string,
  currencyB: Currency | undefined,
  amtB: string,
  formatNumber: FormatNumberFunctionType,
  isSwap = false,
) {
  const formattedA = currencyA
    ? formatNumber({
        input: parseFloat(CurrencyAmount.fromRawAmount(currencyA, amtA).toSignificant()),
        type: NumberType.TokenNonTx,
      })
    : i18n.t('common.unknown')
  const symbolA = currencyA?.symbol ? ` ${currencyA?.symbol}` : ''
  const formattedB = currencyB
    ? formatNumber({
        input: parseFloat(CurrencyAmount.fromRawAmount(currencyB, amtB).toSignificant()),
        type: NumberType.TokenNonTx,
      })
    : i18n.t('common.unknown')
  const symbolB = currencyB?.symbol ? ` ${currencyB?.symbol}` : ''

  const amountWithSymbolA = `${formattedA}${symbolA}`
  const amountWithSymbolB = `${formattedB}${symbolB}`

  return isSwap
    ? i18n.t('activity.transaction.swap.descriptor', {
        amountWithSymbolA,
        amountWithSymbolB,
      })
    : i18n.t('activity.transaction.tokens.descriptor', {
        amountWithSymbolA,
        amountWithSymbolB,
      })
}

type SwapInfoWithExtras = (ExactInputSwapTransactionInfo | ExactOutputSwapTransactionInfo) & {
  settledOutputCurrencyAmountRaw?: string
  isUniswapXOrder?: boolean
}
async function parseSwap(
  swap: SwapInfoWithExtras,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  const [tokenIn, tokenOut] = await Promise.all([
    getCurrency(swap.inputCurrencyId, chainId),
    getCurrency(swap.outputCurrencyId, chainId),
  ])
  // Direct comparison for union type narrowing (ExactInput vs ExactOutput swap info)
  const [inputRaw, outputRaw] =
    swap.tradeType === TradeType.EXACT_INPUT
      ? [
          swap.inputCurrencyAmountRaw,
          swap.settledOutputCurrencyAmountRaw ?? swap.expectedOutputCurrencyAmountRaw,
        ]
      : [swap.expectedInputCurrencyAmountRaw, swap.outputCurrencyAmountRaw]

  return {
    descriptor: buildCurrencyDescriptor(tokenIn, inputRaw, tokenOut, outputRaw, formatNumber, true),
    currencyInfos: [currencyToMinimalCurrencyInfo(tokenIn), currencyToMinimalCurrencyInfo(tokenOut)],
    prefixIconSrc: swap.isUniswapXOrder ? UniswapXBolt : undefined,
  }
}

async function parseBridge(
  bridge: BridgeTransactionInfo,
  inputChainId: UniverseChainId,
  outputChainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  const [tokenIn, tokenOut] = await Promise.all([
    getCurrency(bridge.inputCurrencyId, inputChainId),
    getCurrency(bridge.outputCurrencyId, outputChainId),
  ])
  const inputAmount = tokenIn
    ? formatNumber({
        input: parseFloat(
          CurrencyAmount.fromRawAmount(tokenIn, bridge.inputCurrencyAmountRaw).toSignificant(),
        ),
        type: NumberType.TokenNonTx,
      })
    : i18n.t('common.unknown')
  const outputAmount = tokenOut
    ? formatNumber({
        input: parseFloat(
          CurrencyAmount.fromRawAmount(tokenOut, bridge.outputCurrencyAmountRaw).toSignificant(),
        ),
        type: NumberType.TokenNonTx,
      })
    : i18n.t('common.unknown')
  return {
    descriptor: getBridgeDescriptor({ tokenIn, tokenOut, inputAmount, outputAmount }),
    chainId: inputChainId,
    outputChainId,
    currencyInfos: [currencyToMinimalCurrencyInfo(tokenIn), currencyToMinimalCurrencyInfo(tokenOut)],
    prefixIconSrc: undefined,
  }
}

function parseWrap(
  wrap: TransactionTypeInfo & { unwrapped: boolean; currencyAmountRaw: string },
  chainId: UniverseChainId,
  status: TransactionStatus,
  formatNumber: FormatNumberFunctionType,
): Partial<Activity> {
  const native = nativeOnChain(chainId)
  const wrapped = native.wrapped
  const [input, output] = wrap.unwrapped ? [wrapped, native] : [native, wrapped]

  const descriptor = buildCurrencyDescriptor(
    input,
    wrap.currencyAmountRaw,
    output,
    wrap.currencyAmountRaw,
    formatNumber,
    true,
  )
  const title = getActivityTitle(WebTransactionType.WRAP, status, wrap.unwrapped)
  const currencyInfos =
    wrap.unwrapped
      ? [currencyToMinimalCurrencyInfo(wrapped), currencyToMinimalCurrencyInfo(native)]
      : [currencyToMinimalCurrencyInfo(native), currencyToMinimalCurrencyInfo(wrapped)]

  return { title, descriptor, currencyInfos }
}

async function parseApproval(
  approval: TransactionTypeInfo & { tokenAddress: string; amount: string },
  chainId: UniverseChainId,
  status: TransactionStatus,
): Promise<Partial<Activity>> {
  const currency = await getCurrency(approval.tokenAddress, chainId)
  const descriptor = currency?.symbol ?? currency?.name ?? i18n.t('common.unknown')
  return {
    title: getActivityTitle(
      WebTransactionType.APPROVAL,
      status,
      BigNumber.from(approval.amount).eq(0) /* use alternate if it's a revoke */,
    ),
    descriptor,
    currencyInfos: [currencyToMinimalCurrencyInfo(currency)],
  }
}

type GenericLegacyLPInfo = {
  baseCurrencyId: string
  quoteCurrencyId: string
  expectedAmountBaseRaw: string
  expectedAmountQuoteRaw: string
}
async function parseLegacyLP(
  lp: GenericLegacyLPInfo,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  const [baseCurrency, quoteCurrency] = await Promise.all([
    getCurrency(lp.baseCurrencyId, chainId),
    getCurrency(lp.quoteCurrencyId, chainId),
  ])
  const [baseRaw, quoteRaw] = [lp.expectedAmountBaseRaw, lp.expectedAmountQuoteRaw]
  const descriptor = buildCurrencyDescriptor(
    baseCurrency,
    baseRaw,
    quoteCurrency,
    quoteRaw,
    formatNumber,
  )

  return {
    descriptor,
    currencyInfos: [currencyToMinimalCurrencyInfo(baseCurrency), currencyToMinimalCurrencyInfo(quoteCurrency)],
  }
}

type GenericLiquidityInfo = {
  token0CurrencyId: string
  token1CurrencyId: string
  token0CurrencyAmountRaw: string
  token1CurrencyAmountRaw: string
}
async function parseLiquidity(
  lp: GenericLiquidityInfo,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  const [token0Currency, token1Currency] = await Promise.all([
    getCurrency(lp.token0CurrencyId, chainId),
    getCurrency(lp.token1CurrencyId, chainId),
  ])
  const [token0Raw, token1Raw] = [lp.token0CurrencyAmountRaw, lp.token1CurrencyAmountRaw]
  const descriptor = buildCurrencyDescriptor(
    token0Currency,
    token0Raw,
    token1Currency,
    token1Raw,
    formatNumber,
  )

  return {
    descriptor,
    currencyInfos: [
      currencyToMinimalCurrencyInfo(token0Currency),
      currencyToMinimalCurrencyInfo(token1Currency),
    ],
  }
}

async function parseCollectFees(
  collect: GenericLiquidityInfo,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  return parseLegacyLP(
    {
      baseCurrencyId: collect.token0CurrencyId,
      quoteCurrencyId: collect.token1CurrencyId,
      expectedAmountBaseRaw: collect.token0CurrencyAmountRaw,
      expectedAmountQuoteRaw: collect.token1CurrencyAmountRaw,
    },
    chainId,
    formatNumber,
  )
}

async function parseMigrateCreateV3(
  lp: { baseCurrencyId: string; quoteCurrencyId: string },
  chainId: UniverseChainId,
): Promise<Partial<Activity>> {
  const [baseCurrency, quoteCurrency] = await Promise.all([
    getCurrency(lp.baseCurrencyId, chainId),
    getCurrency(lp.quoteCurrencyId, chainId),
  ])
  const baseSymbol = baseCurrency?.symbol ?? i18n.t('common.unknown')
  const quoteSymbol = quoteCurrency?.symbol ?? i18n.t('common.unknown')
  const descriptor = i18n.t('activity.transaction.tokens.descriptor', {
    amountWithSymbolA: baseSymbol,
    amountWithSymbolB: quoteSymbol,
  })

  return {
    descriptor,
    currencyInfos: [currencyToMinimalCurrencyInfo(baseCurrency), currencyToMinimalCurrencyInfo(quoteCurrency)],
  }
}

async function parseSend(
  send: TransactionTypeInfo & { tokenAddress: string; currencyAmountRaw?: string; recipient: string },
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Partial<Activity>> {
  const amount = send.currencyAmountRaw ?? '0'
  const currency = await getCurrency(send.tokenAddress, chainId)
  const formattedAmount = currency
    ? formatNumber({
        input: parseFloat(CurrencyAmount.fromRawAmount(currency, amount ?? '0').toSignificant()),
        type: NumberType.TokenNonTx,
      })
    : i18n.t('common.unknown')
  return {
    descriptor: i18n.t('activity.transaction.send.descriptor', {
      amountWithSymbol: `${formattedAmount} ${currency?.symbol}`,
      walletAddress: send.recipient,
    }),
    otherAccount: isAddress(send.recipient) || undefined,
    currencyInfos: [currencyToMinimalCurrencyInfo(currency)],
  }
}

async function parseLpIncentivesClaim(
  info: TransactionTypeInfo & { tokenAddress: string },
  chainId: UniverseChainId,
): Promise<Partial<Activity>> {
  const token = await getCurrency(info.tokenAddress, chainId)
  const symbol = token?.symbol ?? i18n.t('common.unknown')
  return {
    descriptor: i18n.t('activity.transaction.lpRewards.descriptor', { symbol }),
    currencyInfos: [currencyToMinimalCurrencyInfo(token)],
  }
}

export async function transactionToActivity(
  details: TransactionDetails | undefined,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
): Promise<Activity | undefined> {
  if (!details) {
    return undefined
  }
  try {
    const defaultFields = {
      hash: details.hash,
      chainId,
      title: getActivityTitle(getWebTransactionType(details.info), details.status),
      status: details.status,
      timestamp: (isConfirmedTx(details) ? details.confirmedTime : details.addedTime) / 1000,
      from: details.from,
      nonce: details.nonce,
      cancelled: details.cancelled,
    }

    let additionalFields: Partial<Activity> = {}
    const info = details.info
    if (info.type === UniswapTransactionType.Swap) {
      additionalFields = await parseSwap(info as SwapInfoWithExtras, chainId, formatNumber)
    } else if (
      info.type === UniswapTransactionType.Approve &&
      'tokenAddress' in info &&
      ('approvalAmount' in info || 'amount' in info)
    ) {
      const approve = info as { tokenAddress: string; approvalAmount?: string; amount?: string }
      const amount = approve.approvalAmount ?? approve.amount ?? '0'
      additionalFields = await parseApproval(
        { ...info, tokenAddress: approve.tokenAddress, amount },
        chainId,
        details.status,
      )
    } else if (isBridgeTransactionInfo(info)) {
      additionalFields = await parseBridge(
        info,
        chainId,
        info.outputChainId ?? chainId,
        formatNumber,
      )
    } else if (info.type === UniswapTransactionType.WebOnly && info.webType === WebTransactionType.APPROVAL && 'tokenAddress' in info && 'amount' in info) {
      additionalFields = await parseApproval(info as TransactionTypeInfo & { tokenAddress: string; amount: string }, chainId, details.status)
    } else if (info.type === UniswapTransactionType.Wrap) {
      additionalFields = parseWrap(info, chainId, details.status, formatNumber)
    } else if (
      (info.type === UniswapTransactionType.WebOnly || info.type === UniswapTransactionType.Liquidity) &&
      [WebTransactionType.ADD_LIQUIDITY_V3_POOL, WebTransactionType.REMOVE_LIQUIDITY_V3, WebTransactionType.ADD_LIQUIDITY_V2_POOL].includes(
        info.webType,
      ) &&
      ('baseCurrencyId' in info || 'token0CurrencyId' in info)
    ) {
      const raw = info as Record<string, unknown>
      const lpInfo: GenericLegacyLPInfo = typeof raw.baseCurrencyId === 'string'
        ? {
            baseCurrencyId: raw.baseCurrencyId,
            quoteCurrencyId: String(raw.quoteCurrencyId ?? ''),
            expectedAmountBaseRaw: String(raw.expectedAmountBaseRaw ?? '0'),
            expectedAmountQuoteRaw: String(raw.expectedAmountQuoteRaw ?? '0'),
          }
        : {
            baseCurrencyId: String(raw.token0CurrencyId ?? raw.inputCurrencyId ?? ''),
            quoteCurrencyId: String(raw.token1CurrencyId ?? raw.outputCurrencyId ?? ''),
            expectedAmountBaseRaw: String(raw.token0CurrencyAmountRaw ?? '0'),
            expectedAmountQuoteRaw: String(raw.token1CurrencyAmountRaw ?? '0'),
          }
      additionalFields = await parseLegacyLP(lpInfo, chainId, formatNumber)
    } else if (
      info.type === UniswapTransactionType.Liquidity &&
      [WebTransactionType.INCREASE_LIQUIDITY, WebTransactionType.DECREASE_LIQUIDITY, WebTransactionType.CREATE_POSITION, WebTransactionType.MIGRATE_LIQUIDITY_V3_TO_V4].includes(
        info.webType,
      )
    ) {
      const lpInfo: GenericLiquidityInfo = {
        token0CurrencyId: String((info as { token0CurrencyId?: string; inputCurrencyId: string }).token0CurrencyId ?? info.inputCurrencyId),
        token1CurrencyId: String((info as { token1CurrencyId?: string; outputCurrencyId: string }).token1CurrencyId ?? info.outputCurrencyId),
        token0CurrencyAmountRaw: String((info as { token0CurrencyAmountRaw?: string }).token0CurrencyAmountRaw ?? '0'),
        token1CurrencyAmountRaw: String((info as { token1CurrencyAmountRaw?: string }).token1CurrencyAmountRaw ?? '0'),
      }
      additionalFields = await parseLiquidity(lpInfo, chainId, formatNumber)
    } else if (info.type === UniswapTransactionType.Liquidity && info.webType === WebTransactionType.COLLECT_FEES) {
      const collectInfo: GenericLiquidityInfo = {
        token0CurrencyId: String((info as { token0CurrencyId?: string }).token0CurrencyId ?? info.inputCurrencyId),
        token1CurrencyId: String((info as { token1CurrencyId?: string }).token1CurrencyId ?? info.outputCurrencyId),
        token0CurrencyAmountRaw: String((info as { token0CurrencyAmountRaw?: string }).token0CurrencyAmountRaw ?? '0'),
        token1CurrencyAmountRaw: String((info as { token1CurrencyAmountRaw?: string }).token1CurrencyAmountRaw ?? '0'),
      }
      additionalFields = await parseCollectFees(collectInfo, chainId, formatNumber)
    } else if (
      (info.type === UniswapTransactionType.Liquidity && info.webType === WebTransactionType.MIGRATE_LIQUIDITY_V2_TO_V3) ||
      (info.type === UniswapTransactionType.WebOnly && info.webType === WebTransactionType.CREATE_V3_POOL)
    ) {
      const raw = info as Record<string, unknown>
      const migrateInfo = typeof raw.baseCurrencyId === 'string'
        ? { baseCurrencyId: raw.baseCurrencyId, quoteCurrencyId: String(raw.quoteCurrencyId ?? '') }
        : { baseCurrencyId: String(raw.inputCurrencyId ?? ''), quoteCurrencyId: String(raw.outputCurrencyId ?? '') }
      additionalFields = await parseMigrateCreateV3(migrateInfo, chainId)
    } else if (info.type === UniswapTransactionType.Send) {
      additionalFields = await parseSend(info, chainId, formatNumber)
    } else if (info.type === UniswapTransactionType.WebOnly && info.webType === WebTransactionType.LP_INCENTIVES_CLAIM_REWARDS && 'tokenAddress' in info) {
      additionalFields = await parseLpIncentivesClaim(info as TransactionTypeInfo & { tokenAddress: string }, chainId)
    } else if (info.type === UniswapTransactionType.WebOnly && info.webType === WebTransactionType.PERMIT) {
      additionalFields = {
        title: i18n.t('common.permit'),
        descriptor: i18n.t('notification.transaction.unknown.success.short'),
        logos: [StaticRouteIcon],
      }
    }

    const activity = { ...defaultFields, ...additionalFields }

    if (details.cancelled) {
      activity.title = CancelledTransactionTitleTable[getWebTransactionType(details.info)]
      activity.status = TransactionStatus.Confirmed
    }

    return activity
  } catch (error) {
    getLogger().warn(
      'parseLocal',
      'transactionToActivity',
      `Failed to parse transaction ${details.hash}`,
      error,
    )
    // Still surface Confirmed/Pending title so ActivityPopup is not blank (production toast).
    return {
      hash: details.hash,
      chainId,
      title: getActivityTitle(getWebTransactionType(details.info), details.status),
      status: details.status,
      timestamp: (isConfirmedTx(details) ? details.confirmedTime : details.addedTime) / 1000,
      from: details.from,
      descriptor: '',
      currencyInfos: [],
    }
  }
}

export function getTransactionToActivityQueryOptions(
  transaction: TransactionDetails | undefined,
  chainId: UniverseChainId,
  formatNumber: FormatNumberFunctionType,
) {
  return queryOptions({
    queryKey: [ReactQueryCacheKey.TransactionToActivity, transaction, chainId],
    queryFn: async () => transactionToActivity(transaction, chainId, formatNumber),
  })
}

export function getSignatureToActivityQueryOptions(
  signature: SignatureDetails | undefined,
  formatNumber: FormatNumberFunctionType,
) {
  return queryOptions({
    queryKey: [ReactQueryCacheKey.SignatureToActivity, signature],
    queryFn: async () => signatureToActivity(signature, formatNumber),
  })
}

function convertToSecTimestamp(timestamp: number) {
  // UNIX timestamp in ms for Jan 1, 2100
  const threshold: number = 4102444800000
  if (timestamp >= threshold) {
    return Math.floor(timestamp / 1000)
  } else {
    return timestamp
  }
}

export async function signatureToActivity(
  signature: SignatureDetails | undefined,
  formatNumber: FormatNumberFunctionType,
): Promise<Activity | undefined> {
  if (!signature) {
    return undefined
  }
  switch (signature.type) {
    case SignatureType.SIGN_UNISWAPX_ORDER:
    case SignatureType.SIGN_UNISWAPX_V2_ORDER:
    case SignatureType.SIGN_UNISWAPX_V3_ORDER:
    case SignatureType.SIGN_PRIORITY_ORDER:
    case SignatureType.SIGN_LIMIT: {
      // Only returns Activity items for orders that don't have an on-chain counterpart
      if (isOnChainOrder(signature.status)) {
        return undefined
      }

      const { title, statusMessage, status } =
        signature.type === SignatureType.SIGN_LIMIT
          ? LimitOrderTextTable[signature.status]
          : OrderTextTable[signature.status]

      return {
        hash: signature.orderHash,
        chainId: signature.chainId,
        title,
        status,
        offchainOrderDetails: signature,
        timestamp: convertToSecTimestamp(signature.addedTime),
        from: signature.offerer,
        statusMessage,
        prefixIconSrc: UniswapXBolt,
        ...(await parseSwap(signature.swapInfo, signature.chainId, formatNumber)),
      }
    }
    default:
      return undefined
  }
}

export function useLocalActivities(account: string): ActivityMap {
  const allTransactions = useMultichainTransactions()
  const allSignatures = useAllSignatures()
  const { formatNumber } = useFormatter()
  const { chains } = useEnabledChains()

  const { data } = useQuery({
    queryKey: [ReactQueryCacheKey.LocalActivities, account, allTransactions, allSignatures],
    queryFn: async () => {
      const transactions = Object.values(allTransactions)
        .filter(([transaction]) => transaction.from === account)
        .filter(([, chainId]) => chains.includes(chainId))
        .map(([transaction, chainId]) => transactionToActivity(transaction, chainId, formatNumber))
      const signatures = Object.values(allSignatures)
        .filter((signature) => signature.offerer === account)
        .map((signature) => signatureToActivity(signature, formatNumber))

      return (await Promise.all([...transactions, ...signatures])).reduce((acc, activity) => {
        if (activity) {
          acc[activity.hash] = activity
        }
        return acc
      }, {} as ActivityMap)
    },
  })

  return data ?? {}
}
