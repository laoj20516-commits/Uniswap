import { BigNumber } from '@ethersproject/bignumber'
import {
  Currency,
  NONFUNGIBLE_POSITION_MANAGER_ADDRESSES,
  TradeType,
  UNI_ADDRESSES,
  V4_PERMISSIONED_POSITION_MANAGER_ADDRESSES,
  V4_POSITION_MANAGER_ADDRESSES,
} from '@uniswap/sdk-core'
import UniswapXBolt from 'assets/svg/bolt.svg'
import moonpayLogoSrc from 'assets/svg/moonpay.svg'
import permit2LogoSrc from 'assets/svg/permit2.svg'
import { Activity } from 'components/AccountDrawer/MiniPortfolio/Activity/types'
import {
  LimitOrderTextTable,
  MOONPAY_SENDER_ADDRESSES,
  OrderTextTable,
} from 'components/AccountDrawer/MiniPortfolio/constants'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { formatUnits, parseUnits } from 'ethers/lib/utils'
import { gqlTokenToCurrencyInfo } from 'graphql/data/types'
import { gqlToCurrency, supportedChainIdFromGQLChain } from 'graphql/data/util'
import ms from 'ms'
import { useEffect, useState } from 'react'
import { parseRemote as parseRemoteSignature } from 'state/signatures/parseRemote'
import { OrderActivity, SignatureType, UniswapXOrderDetails } from 'state/signatures/types'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { UniswapXOrderStatus } from 'types/uniswapx'
import { Flex, Text, styled } from 'ui/src'
import { Arrow } from 'ui/src/components/arrow/Arrow'
import { iconSizes } from 'ui/src/theme'
import { NetworkLogo } from 'uniswap/src/components/CurrencyLogo/NetworkLogo'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import {
  AssetActivityPartsFragment,
  Currency as GQLCurrency,
  NftApprovalPartsFragment,
  NftApproveForAllPartsFragment,
  NftTransferPartsFragment,
  OnRampTransactionDetailsPartsFragment,
  OnRampTransferPartsFragment,
  TokenApprovalPartsFragment,
  TokenAssetPartsFragment,
  TokenTransferPartsFragment,
  TransactionDetailsPartsFragment,
  TransactionDirection,
  TransactionStatus,
  TransactionType,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import i18n from 'uniswap/src/i18n'
import { isAddress, isSameAddress } from 'utilities/src/addresses'
import { getLogger } from 'utilities/src/logger/logger'
import { NumberType, useFormatter } from 'utils/formatNumbers'

type TransactionChanges = {
  NftTransfer: NftTransferPartsFragment[]
  TokenTransfer: TokenTransferPartsFragment[]
  TokenApproval: TokenApprovalPartsFragment[]
  NftApproval: NftApprovalPartsFragment[]
  NftApproveForAll: NftApproveForAllPartsFragment[]
}

type FormatNumberOrStringFunctionType = ReturnType<typeof useFormatter>['formatNumberOrString']

/** Backend contract metadata API response: address -> { titleKey, descriptorKey?, logos? } */
/* eslint-disable-next-line import/no-unused-modules -- used in useContractMetadata fetch */
type BackendContractMetadataResponse = Record<
  string,
  { titleKey: string; descriptorKey?: string; logos?: string[] }
>

const PERMIT2_ADDRESS = '0x000000000022d473030f116ddee9f6b43ac78ba3'

/** Build Activity-shaped map from backend response; uses i18n for title/descriptor, Permit2 gets local logo when logos empty. */
/* eslint-disable-next-line import/no-unused-modules -- used in useContractMetadata */
function buildContractMetadataMap(
  data: BackendContractMetadataResponse | null,
): Record<string, Partial<Activity>> {
  if (!data || typeof data !== 'object') {
    return {}
  }
  const map: Record<string, Partial<Activity>> = {}
  for (const [addr, entry] of Object.entries(data)) {
    if (!entry?.titleKey) {
      continue
    }
    const key = addr.toLowerCase()
    let logos = entry.logos && entry.logos.length > 0 ? entry.logos : undefined
    if (key === PERMIT2_ADDRESS && (!logos || logos.length === 0)) {
      logos = [permit2LogoSrc]
    }
    map[key] = {
      title: i18n.t(entry.titleKey),
      descriptor: entry.descriptorKey ? i18n.t(entry.descriptorKey) : undefined,
      logos,
    }
  }
  return map
}

/** Fallback when backend is unavailable; same shape as before. */
const COMMON_CONTRACTS: { [key: string]: Partial<Activity> | undefined } = {
  [UNI_ADDRESSES[UniverseChainId.Mainnet].toLowerCase()]: {
    title: i18n.t('common.uniGovernance'),
    descriptor: i18n.t('common.contractInteraction'),
    logos: [
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/logo.png',
    ],
  },
  [PERMIT2_ADDRESS]: {
    title: i18n.t('common.permit2'),
    descriptor: i18n.t('common.uniswapProtocol'),
    logos: [permit2LogoSrc],
  },
  '0x4976fb03c32e5b8cfe2b6ccb31c09ba78ebaba41': {
    title: i18n.t('common.ethereumNameService'),
    descriptor: i18n.t('common.publicResolver'),
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  '0x58774bb8acd458a640af0b88238369a167546ef2': {
    title: i18n.t('common.ethereumNameService'),
    descriptor: i18n.t('common.dnsRegistrar'),
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  '0x084b1c3c81545d370f3634392de611caabff8148': {
    title: i18n.t('common.ethereumNameService'),
    descriptor: i18n.t('common.reverseRegistrar'),
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
  '0x283af0b28c62c092c9727f1ee09c02ca627eb7f5': {
    title: i18n.t('common.ethereumNameService'),
    descriptor: i18n.t('common.ethRegistrarController'),
    logos: [
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076',
    ],
  },
}

/** Fetches contract metadata from backend and returns map keyed by lowercase address. Used by activity feed. */
export function useContractMetadata(): {
  contractMetadata: Record<string, Partial<Activity>>
  loading: boolean
} {
  const [contractMetadata, setContractMetadata] = useState<Record<string, Partial<Activity>>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch('/api/contract-metadata')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BackendContractMetadataResponse | null) => {
        if (cancelled) {
          return
        }
        setContractMetadata(buildContractMetadataMap(data))
      })
      .catch(() => {
        if (!cancelled) {
          setContractMetadata({})
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  return { contractMetadata, loading }
}

const SPAMMABLE_ACTIVITY_TYPES = [
  TransactionType.Receive,
  TransactionType.Mint,
  TransactionType.Unknown,
]
function isSpam(
  { NftTransfer, TokenTransfer }: TransactionChanges,
  details: TransactionDetailsPartsFragment,
  account: string,
): boolean {
  if (!SPAMMABLE_ACTIVITY_TYPES.includes(details.type) || details.from === account) {
    return false
  }
  return (
    NftTransfer.some((nft) => nft.asset.isSpam) ||
    TokenTransfer.some((t) => t.asset.project?.isSpam)
  )
}

function callsV3PositionManagerContract(assetActivity: TransactionActivity) {
  const supportedChain = supportedChainIdFromGQLChain(assetActivity.chain)
  if (!supportedChain) {
    return false
  }
  return isSameAddress(
    assetActivity.details.to,
    NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[supportedChain],
  )
}

function callsV4PositionManagerContract(assetActivity: TransactionActivity) {
  const supportedChain = supportedChainIdFromGQLChain(assetActivity.chain)
  if (!supportedChain) {
    return false
  }

  const v4PositionManager = V4_POSITION_MANAGER_ADDRESSES[supportedChain]
  const permissionedV4PositionManager = V4_PERMISSIONED_POSITION_MANAGER_ADDRESSES[supportedChain]
  return (
    (v4PositionManager ? isSameAddress(assetActivity.details.to, v4PositionManager) : false) ||
    (permissionedV4PositionManager
      ? isSameAddress(assetActivity.details.to, permissionedV4PositionManager)
      : false)
  )
}
function callsPositionManagerContract(assetActivity: TransactionActivity) {
  return (
    callsV3PositionManagerContract(assetActivity) || callsV4PositionManagerContract(assetActivity)
  )
}

// Gets counts for number of NFTs in each collection present
function getCollectionCounts(nftTransfers: NftTransferPartsFragment[]): {
  [key: string]: number | undefined
} {
  return nftTransfers.reduce((acc, NFTChange) => {
    const key = NFTChange.asset.collection?.name ?? NFTChange.asset.name
    if (key) {
      acc[key] = (acc?.[key] ?? 0) + 1
    }
    return acc
  }, {} as { [key: string]: number | undefined })
}

function getSwapTitle(
  sent: TokenTransferPartsFragment,
  received: TokenTransferPartsFragment,
): string | undefined {
  const supportedSentChain = supportedChainIdFromGQLChain(sent.asset.chain)
  const supportedReceivedChain = supportedChainIdFromGQLChain(received.asset.chain)
  if (!supportedSentChain || !supportedReceivedChain) {
    getLogger().error(new Error('Invalid activity from unsupported chain received from GQL'), {
      tags: {
        file: 'parseRemote',
        function: 'getSwapTitle',
      },
      extra: { sentAsset: sent.asset, receivedAsset: received.asset },
    })
    return undefined
  }
  if (
    sent.tokenStandard === NATIVE_CHAIN_ID &&
    isSameAddress(nativeOnChain(supportedSentChain).wrapped.address, received.asset.address)
  ) {
    return i18n.t('common.wrapped')
  } else if (
    received.tokenStandard === NATIVE_CHAIN_ID &&
    isSameAddress(nativeOnChain(supportedReceivedChain).wrapped.address, received.asset.address)
  ) {
    return i18n.t('common.unwrapped')
  } else {
    return i18n.t('common.swapped')
  }
}

function getSwapDescriptor({
  tokenIn,
  inputAmount,
  tokenOut,
  outputAmount,
}: {
  tokenIn: TokenAssetPartsFragment
  outputAmount: string
  tokenOut: TokenAssetPartsFragment
  inputAmount: string
}) {
  return i18n.t('activity.transaction.swap.descriptor', {
    amountWithSymbolA: `${inputAmount} ${tokenIn.symbol}`,
    amountWithSymbolB: `${outputAmount} ${tokenOut.symbol}`,
  })
}

function getChainIdFromGqlTokenOrCurrency(
  token?: TokenAssetPartsFragment | Currency,
): number | null {
  if (!token) {
    return null
  }
  if ('chainId' in token) {
    return token.chainId
  }
  return supportedChainIdFromGQLChain(token.chain) ?? null
}

const StyledBridgeAmountText = styled(Text, {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  variant: 'body2',
})

export function getBridgeDescriptor({
  tokenIn,
  inputAmount,
  tokenOut,
  outputAmount,
}: {
  tokenIn?: TokenAssetPartsFragment | Currency
  outputAmount: string
  tokenOut?: TokenAssetPartsFragment | Currency
  inputAmount: string
}) {
  const inputChain = getChainIdFromGqlTokenOrCurrency(tokenIn)
  const outputChain = getChainIdFromGqlTokenOrCurrency(tokenOut)
  return (
    <Flex row alignItems="center" gap="4px">
      <NetworkLogo chainId={inputChain} size={16} borderRadius={6} />
      <StyledBridgeAmountText>
        {inputAmount}&nbsp;{tokenIn?.symbol ?? i18n.t('common.unknown')}
      </StyledBridgeAmountText>
      <Arrow direction="e" color="$neutral3" size={iconSizes.icon16} />
      <NetworkLogo chainId={outputChain} size={16} borderRadius={6} />
      <StyledBridgeAmountText>
        {outputAmount}&nbsp;{tokenOut?.symbol ?? i18n.t('common.unknown')}
      </StyledBridgeAmountText>
    </Flex>
  )
}

/**
 *
 * @param transactedValue Transacted value amount from TokenTransfer API response
 * @returns parsed & formatted USD value as a string if currency is of type USD
 */
function getTransactedValue(
  transactedValue: TokenTransferPartsFragment['transactedValue'],
): number | undefined {
  if (!transactedValue) {
    return undefined
  }
  const price =
    transactedValue?.currency === GQLCurrency.Usd ? transactedValue.value ?? undefined : undefined
  return price
}

type SwapAmounts = {
  inputAmount: string
  inputAmountRaw: string
  inputCurrencyId: string
  outputAmount: string
  outputAmountRaw: string
  outputCurrencyId: string
  sent: TokenTransferPartsFragment
  received: TokenTransferPartsFragment
}

// exported for testing
// eslint-disable-next-line import/no-unused-modules
export function parseSwapAmounts(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
): SwapAmounts | undefined {
  const sent = changes.TokenTransfer.find((t) => t.direction === 'OUT')
  // Any leftover native token is refunded on exact_out swaps where the input token is native
  const refund = changes.TokenTransfer.find(
    (t) =>
      t.direction === 'IN' && t.asset.id === sent?.asset.id && t.asset.standard === NATIVE_CHAIN_ID,
  )
  const received = changes.TokenTransfer.find((t) => t.direction === 'IN' && t !== refund)
  if (!sent || !received) {
    return undefined
  }
  const inputCurrencyId = sent.asset.standard === NATIVE_CHAIN_ID ? 'ETH' : sent.asset.address
  const outputCurrencyId =
    received.asset.standard === NATIVE_CHAIN_ID ? 'ETH' : received.asset.address
  if (!inputCurrencyId || !outputCurrencyId) {
    return undefined
  }

  const sentQuantity = parseUnits(sent.quantity, sent.asset.decimals)
  const refundQuantity = refund
    ? parseUnits(refund.quantity, refund.asset.decimals)
    : BigNumber.from(0)
  const receivedQuantity = parseUnits(received.quantity, received.asset.decimals)

  const adjustedInput = sentQuantity.sub(refundQuantity)
  const inputAmountRaw = adjustedInput.toString()
  const outputAmountRaw = receivedQuantity.toString()
  const inputAmount = formatNumberOrString({
    input: formatUnits(adjustedInput, sent.asset.decimals),
    type: NumberType.TokenNonTx,
  })
  const outputAmount = formatNumberOrString({
    input: received.quantity,
    type: NumberType.TokenNonTx,
  })
  return {
    sent,
    received,
    inputAmount,
    outputAmount,
    inputCurrencyId,
    outputCurrencyId,
    inputAmountRaw,
    outputAmountRaw,
  }
}

function parseSwap(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
) {
  if (changes.NftTransfer.length > 0 && changes.TokenTransfer.length === 1) {
    const collectionCounts = getCollectionCounts(changes.NftTransfer)

    const title =
      changes.NftTransfer[0].direction === 'IN' ? i18n.t('common.bought') : i18n.t('common.sold')
    const descriptor = Object.entries(collectionCounts)
      .map(([collectionName, count]) => `${count} ${collectionName}`)
      .join()

    return { title, descriptor }
  }
  // Some swaps may have more than 2 transfers, e.g. swaps with fees on transfer
  if (changes.TokenTransfer.length >= 2) {
    const swapAmounts = parseSwapAmounts(changes, formatNumberOrString)

    if (swapAmounts) {
      const { sent, received, inputAmount, outputAmount } = swapAmounts
      return {
        title: getSwapTitle(sent, received),
        descriptor: getSwapDescriptor({
          tokenIn: sent.asset,
          inputAmount,
          tokenOut: received.asset,
          outputAmount,
        }),
        currencyInfos: [gqlTokenToCurrencyInfo(sent.asset), gqlTokenToCurrencyInfo(received.asset)],
      }
    }
  }
  return { title: i18n.t('common.unknownSwap') }
}

function parseBridge(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
) {
  const swapAmounts = parseSwapAmounts(changes, formatNumberOrString)

  if (swapAmounts) {
    const { sent, received, inputAmount, outputAmount } = swapAmounts
    return {
      title: getSwapTitle(sent, received),
      descriptor: getBridgeDescriptor({
        tokenIn: sent.asset,
        inputAmount,
        tokenOut: received.asset,
        outputAmount,
      }),
      currencyInfos: [gqlTokenToCurrencyInfo(sent.asset), gqlTokenToCurrencyInfo(received.asset)],
    }
  }
  return { title: i18n.t('common.unknownBridge') }
}

function parseV2PositionCreation(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
) {
  const lpTokenIndex = changes.TokenTransfer.findIndex(
    (transfer) =>
      transfer.asset.symbol === 'UNI-V2' && transfer.direction === TransactionDirection.In,
  )
  const transfers = changes.TokenTransfer.filter(
    (transfer, i) => i !== lpTokenIndex && transfer.direction === TransactionDirection.Out,
  )

  if (lpTokenIndex > -1 && transfers.length === 2) {
    return {
      title: i18n.t('pool.createdPosition'),
      ...parseLPTransfers(
        {
          ...changes,
          TokenTransfer: transfers,
        },
        formatNumberOrString,
      ),
    }
  }

  return undefined
}

/**
 * Wrap/unwrap transactions are labelled as lend transactions on the backend.
 * This function parses the transaction changes to determine if the transaction is a wrap/unwrap transaction.
 */
function parseLend(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
) {
  const native = changes.TokenTransfer.find((t) => t.tokenStandard === NATIVE_CHAIN_ID)?.asset
  const erc20 = changes.TokenTransfer.find((t) => t.tokenStandard === 'ERC20')?.asset
  if (
    native &&
    erc20 &&
    gqlToCurrency(native)?.wrapped.address === gqlToCurrency(erc20)?.wrapped.address
  ) {
    return parseSwap(changes, formatNumberOrString)
  }
  // Edge case: v2 position creation
  const v2PositionCreation = parseV2PositionCreation(changes, formatNumberOrString)
  if (v2PositionCreation) {
    return v2PositionCreation
  }

  return { title: i18n.t('common.unknownLend') }
}

function parseSwapOrder(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  assetActivity: TransactionActivity,
) {
  const offchainOrderDetails = offchainOrderDetailsFromGraphQLTransactionActivity(
    assetActivity,
    changes,
    formatNumberOrString,
  )
  return {
    ...parseSwap(changes, formatNumberOrString),
    prefixIconSrc: UniswapXBolt,
    offchainOrderDetails,
  }
}

export function offchainOrderDetailsFromGraphQLTransactionActivity(
  activity: AssetActivityPartsFragment & { details: TransactionDetailsPartsFragment },
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
): UniswapXOrderDetails | undefined {
  const chainId = supportedChainIdFromGQLChain(activity.chain)
  if (!activity || !activity.details || !chainId) {
    return undefined
  }
  if (changes.TokenTransfer.length < 2) {
    return undefined
  }

  const swapAmounts = parseSwapAmounts(changes, formatNumberOrString)

  if (!swapAmounts) {
    return undefined
  }

  const { inputCurrencyId, outputCurrencyId, inputAmountRaw, outputAmountRaw } = swapAmounts

  return {
    orderHash: activity.details.hash,
    id: activity.details.id,
    offerer: activity.details.from,
    txHash: activity.details.hash,
    chainId,
    status: UniswapXOrderStatus.FILLED,
    addedTime: activity.timestamp,
    swapInfo: {
      isUniswapXOrder: true,
      type: UniswapTransactionType.Swap,
      tradeType: TradeType.EXACT_INPUT,
      inputCurrencyId,
      outputCurrencyId,
      inputCurrencyAmountRaw: inputAmountRaw,
      expectedOutputCurrencyAmountRaw: outputAmountRaw,
      minimumOutputCurrencyAmountRaw: outputAmountRaw,
      settledOutputCurrencyAmountRaw: outputAmountRaw,
    },
  }
}

function parseApprove(changes: TransactionChanges) {
  if (changes.TokenApproval.length === 1) {
    const title =
      parseInt(changes.TokenApproval[0].quantity) === 0
        ? i18n.t('common.revokedApproval')
        : i18n.t('common.approved')
    const descriptor = `${changes.TokenApproval[0].asset.symbol}`
    const currencyInfos = [gqlTokenToCurrencyInfo(changes.TokenApproval[0].asset)]
    return { title, descriptor, currencyInfos }
  }
  return { title: i18n.t('common.unknownApproval') }
}

function parseLPTransfers(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
) {
  const poolTokenA = changes.TokenTransfer[0]
  const poolTokenB = changes.TokenTransfer[1]

  const tokenAQuanitity = formatNumberOrString({
    input: poolTokenA.quantity,
    type: NumberType.TokenNonTx,
  })
  const tokenBQuantity = formatNumberOrString({
    input: poolTokenB.quantity,
    type: NumberType.TokenNonTx,
  })

  return {
    descriptor: i18n.t('activity.transaction.tokens.descriptor', {
      amountWithSymbolA: `${tokenAQuanitity} ${poolTokenA.asset.symbol}`,
      amountWithSymbolB: `${tokenBQuantity} ${poolTokenB.asset.symbol}`,
    }),
    logos: [poolTokenA.asset.project?.logo?.url, poolTokenB.asset.project?.logo?.url],
    currencyInfos: [gqlTokenToCurrencyInfo(poolTokenA.asset), gqlTokenToCurrencyInfo(poolTokenB.asset)],
  }
}

type TransactionActivity = AssetActivityPartsFragment & { details: TransactionDetailsPartsFragment }
type FiatOnRampActivity = AssetActivityPartsFragment & {
  details: OnRampTransactionDetailsPartsFragment
}

function parseSendReceive(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  _assetActivity: TransactionActivity,
) {
  let transfer: NftTransferPartsFragment | TokenTransferPartsFragment | undefined
  let assetName: string | undefined
  let amount: string | undefined
  let currencyInfos: Array<ReturnType<typeof gqlTokenToCurrencyInfo>> | undefined
  if (changes.NftTransfer.length === 1) {
    transfer = changes.NftTransfer[0]
    assetName = transfer.asset.collection?.name
    amount = '1'
  } else if (changes.TokenTransfer.length === 1) {
    transfer = changes.TokenTransfer[0]
    assetName = transfer.asset.symbol
    amount = formatNumberOrString({ input: transfer.quantity, type: NumberType.TokenNonTx })
    currencyInfos = [gqlTokenToCurrencyInfo(transfer.asset)]
  }

  if (transfer && assetName && amount) {
    const isMoonpayPurchase = MOONPAY_SENDER_ADDRESSES.some((address) =>
      isSameAddress(address, transfer?.sender),
    )
    const otherAccount = isAddress(transfer.recipient) || undefined

    if (transfer.direction === 'IN') {
      return isMoonpayPurchase && transfer.__typename === 'TokenTransfer'
        ? {
            title: i18n.t('common.purchased'),
            descriptor: i18n.t('activity.transaction.swap.descriptor', {
              amountWithSymbolA: `${amount} ${assetName}`,
              amountWithSymbolB: formatNumberOrString({
                input: getTransactedValue(transfer.transactedValue),
                type: NumberType.FiatTokenPrice,
              }),
            }),
            logos: [moonpayLogoSrc],
            currencyInfos,
          }
        : {
            title: i18n.t('common.received'),
            descriptor: i18n.t('activity.transaction.receive.descriptor', {
              amountWithSymbol: `${amount} ${assetName}`,
              walletAddress: otherAccount,
            }),
            otherAccount,
            currencyInfos,
          }
    } else {
      return {
        title: i18n.t('common.sent'),
        descriptor: i18n.t('activity.transaction.send.descriptor', {
          amountWithSymbol: `${amount} ${assetName}`,
          walletAddress: otherAccount,
        }),
        otherAccount,
        currencyInfos,
      }
    }
  }
  return { title: i18n.t('common.unknownSend') }
}

function parseMint(
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  assetActivity: TransactionActivity,
) {
  const collectionMap = getCollectionCounts(changes.NftTransfer)
  if (Object.keys(collectionMap).length === 1) {
    const collectionName = Object.keys(collectionMap)[0]

    // Edge case: Minting a v3 positon represents adding liquidity
    if (
      callsPositionManagerContract(assetActivity) &&
      (changes.TokenTransfer.length === 1 || changes.TokenTransfer.length === 2)
    ) {
      if (callsV3PositionManagerContract(assetActivity)) {
        return {
          title: i18n.t('common.addedLiquidity'),
          ...parseLPTransfers(changes, formatNumberOrString),
        }
      }

      if (callsV4PositionManagerContract(assetActivity)) {
        return {
          title: i18n.t('pool.createdPosition'),
          ...parseLPTransfers(changes, formatNumberOrString),
        }
      }
    }
    return {
      title: i18n.t('common.minted'),
      descriptor: `${collectionMap[collectionName]} ${collectionName}`,
    }
  }
  return { title: i18n.t('common.unknownMint') }
}

function parseUnknown(
  _changes: TransactionChanges,
  _formatNumberOrString: FormatNumberOrStringFunctionType,
  assetActivity: TransactionActivity,
  contractMetadata?: Record<string, Partial<Activity>>,
) {
  const addr = assetActivity.details.to?.toLowerCase()
  const meta = contractMetadata?.[addr ?? ''] ?? COMMON_CONTRACTS[addr ?? '']
  return {
    title: i18n.t('common.contractInteraction'),
    ...meta,
  }
}

type TransactionTypeParser = (
  changes: TransactionChanges,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  assetActivity: TransactionActivity,
  contractMetadata?: Record<string, Partial<Activity>>,
) => Partial<Activity>
const ActivityParserByType: { [key: string]: TransactionTypeParser | undefined } = {
  [TransactionType.Swap]: parseSwap,
  [TransactionType.Lend]: parseLend,
  [TransactionType.SwapOrder]: parseSwapOrder,
  [TransactionType.Approve]: parseApprove,
  [TransactionType.Send]: parseSendReceive,
  [TransactionType.Receive]: parseSendReceive,
  [TransactionType.Mint]: parseMint,
  [TransactionType.Bridging]: parseBridge,
  [TransactionType.Unknown]: parseUnknown,
}

function getLogoSrcs(changes: TransactionChanges): Array<string | undefined> {
  // Uses set to avoid duplicate logos (e.g. nft's w/ same image url)
  const logoSet = new Set<string | undefined>()
  // Uses only NFT logos if they are present (will not combine nft image w/ token image)
  if (changes.NftTransfer.length > 0) {
    changes.NftTransfer.forEach((nftChange) => logoSet.add(nftChange.asset.image?.url))
  } else {
    changes.TokenTransfer.forEach((tokenChange) =>
      logoSet.add(tokenChange.asset.project?.logo?.url),
    )
    changes.TokenApproval.forEach((tokenChange) =>
      logoSet.add(tokenChange.asset.project?.logo?.url),
    )
  }
  return Array.from(logoSet)
}

function parseUniswapXOrder(activity: OrderActivity): Activity | undefined {
  const signature = parseRemoteSignature(activity)

  // If the order is open, do not render it.
  if (signature.status === UniswapXOrderStatus.OPEN) {
    return undefined
  }

  const { inputToken, inputTokenQuantity, outputToken, outputTokenQuantity } = activity.details
  const { title, status } =
    signature.type === SignatureType.SIGN_LIMIT
      ? LimitOrderTextTable[signature.status]
      : OrderTextTable[signature.status]
  return {
    hash: signature.orderHash,
    chainId: signature.chainId,
    offchainOrderDetails: signature,
    timestamp: activity.timestamp,
    logos: [inputToken.project?.logo?.url, outputToken.project?.logo?.url],
    currencyInfos: [gqlTokenToCurrencyInfo(inputToken), gqlTokenToCurrencyInfo(outputToken)],
    descriptor: getSwapDescriptor({
      tokenIn: inputToken,
      inputAmount: inputTokenQuantity,
      tokenOut: outputToken,
      outputAmount: outputTokenQuantity,
    }),
    from: signature.offerer,
    prefixIconSrc: UniswapXBolt,
    title,
    status,
  }
}

function parseFiatOnRampTransaction(activity: TransactionActivity | FiatOnRampActivity): Activity {
  const chainId = supportedChainIdFromGQLChain(activity.chain)
  if (!chainId) {
    const error = new Error('Invalid activity from unsupported chain received from GQL')
    getLogger().error(error, {
      tags: {
        file: 'parseRemote',
        function: 'parseRemote',
      },
      extra: { activity },
    })
    throw error
  }
  if (activity.details.__typename === 'OnRampTransactionDetails') {
    const onRampTransfer = activity.details.onRampTransfer
    return {
      from: activity.details.receiverAddress,
      hash: activity.id,
      chainId,
      timestamp: activity.timestamp,
      logos: [onRampTransfer.token.project?.logo?.url],
      currencyInfos: [gqlTokenToCurrencyInfo(onRampTransfer.token)],
      title: i18n.t('fiatOnRamp.purchasedOn', {
        serviceProvider: onRampTransfer.serviceProvider.name,
      }),
      descriptor: i18n.t('fiatOnRamp.exchangeRate', {
        outputAmount: onRampTransfer.amount,
        outputSymbol: onRampTransfer.token.symbol,
        inputAmount: onRampTransfer.sourceAmount,
        inputSymbol: onRampTransfer.sourceCurrency,
      }),
      suffixIconSrc: onRampTransfer.serviceProvider.logoDarkUrl,
      status: activity.details.status,
    }
  } else if (activity.details.__typename === 'TransactionDetails') {
    const assetChange = activity.details.assetChanges[0]
    if (assetChange?.__typename !== 'OnRampTransfer') {
      getLogger().error('Unexpected asset change type, expected OnRampTransfer', {
        tags: {
          file: 'parseRemote',
          function: 'parseRemote',
        },
      })
    }
    const onRampTransfer = assetChange as OnRampTransferPartsFragment
    return {
      from: activity.details.from,
      hash: activity.details.hash,
      chainId,
      timestamp: activity.timestamp,
      logos: [onRampTransfer.token.project?.logo?.url],
      currencyInfos: [gqlTokenToCurrencyInfo(onRampTransfer.token)],
      title: i18n.t('fiatOnRamp.purchasedOn', {
        serviceProvider: onRampTransfer.serviceProvider.name,
      }),
      descriptor: i18n.t('fiatOnRamp.exchangeRate', {
        outputAmount: onRampTransfer.amount,
        outputSymbol: onRampTransfer.token.symbol,
        inputAmount: onRampTransfer.sourceAmount,
        inputSymbol: onRampTransfer.sourceCurrency,
      }),
      suffixIconSrc: onRampTransfer.serviceProvider.logoDarkUrl,
      status: activity.details.status,
    }
  } else {
    const error = new Error('Invalid Fiat On Ramp activity type received from GQL')
    getLogger().error(error, {
      tags: {
        file: 'parseRemote',
        function: 'parseFiatOnRampTransaction',
      },
      extra: { activity },
    })
    throw error
  }
}

type OffRampActivityDetails = {
  __typename: 'OffRampTransactionDetails'
  id: string
  status: TransactionStatus
  senderAddress: string
  offRampTransfer: {
    token: { project?: { logo?: { url: string } }; symbol?: string }
    amount: number
    destinationCurrency?: string | null
    destinationAmount: number
    serviceProvider: { name: string; logoDarkUrl: string }
  }
}

function parseFiatOffRampTransaction(
  activity: AssetActivityPartsFragment & { details: OffRampActivityDetails },
): Activity {
  const chainId = supportedChainIdFromGQLChain(activity.chain)
  if (!chainId) {
    const error = new Error('Invalid activity from unsupported chain received from GQL')
    getLogger().error(error, {
      tags: { file: 'parseRemote', function: 'parseFiatOffRampTransaction' },
      extra: { activity },
    })
    throw error
  }
  const offRampTransfer = activity.details.offRampTransfer
  return {
    from: activity.details.senderAddress,
    hash: activity.id,
    chainId,
    timestamp: activity.timestamp,
    logos: [offRampTransfer.token.project?.logo?.url],
    currencyInfos: [gqlTokenToCurrencyInfo(offRampTransfer.token as Parameters<typeof gqlTokenToCurrencyInfo>[0])],
    title: i18n.t('fiatOffRamp.soldOn', {
      serviceProvider: offRampTransfer.serviceProvider.name,
    }),
    descriptor: i18n.t('fiatOffRamp.summary.total', {
      cryptoAmount: String(offRampTransfer.amount),
      fiatAmount: `${offRampTransfer.destinationAmount} ${offRampTransfer.destinationCurrency ?? ''}`.trim(),
    }),
    suffixIconSrc: offRampTransfer.serviceProvider.logoDarkUrl,
    status: activity.details.status,
  }
}

function parseRemoteActivity(
  assetActivity: AssetActivityPartsFragment | undefined,
  account: string,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  contractMetadata?: Record<string, Partial<Activity>>,
): Activity | undefined {
  try {
    if (!assetActivity) {
      return undefined
    }

    if (assetActivity.details.__typename === 'OffRampTransactionDetails') {
      return parseFiatOffRampTransaction(assetActivity as AssetActivityPartsFragment & { details: OffRampActivityDetails })
    }

    if (
      assetActivity.details.__typename === 'TransactionDetails' &&
      assetActivity.details.type === TransactionType.OffRamp
    ) {
      return undefined
    }

    if (assetActivity.details.__typename === 'SwapOrderDetails') {
      // UniswapX orders are returned as SwapOrderDetails until they are filled onchain, at which point they are returned as TransactionDetails
      return parseUniswapXOrder(assetActivity as OrderActivity)
    }

    if (
      assetActivity.details.__typename === 'OnRampTransactionDetails' ||
      (assetActivity.details.__typename === 'TransactionDetails' &&
        assetActivity.details.type === TransactionType.OnRamp)
    ) {
      return parseFiatOnRampTransaction(assetActivity as TransactionActivity)
    }

    const changes = assetActivity.details.assetChanges.reduce(
      (acc: TransactionChanges, assetChange) => {
        if (assetChange?.__typename === 'NftApproval') {
          acc.NftApproval.push(assetChange)
        } else if (assetChange?.__typename === 'NftApproveForAll') {
          acc.NftApproveForAll.push(assetChange)
        } else if (assetChange?.__typename === 'NftTransfer') {
          acc.NftTransfer.push(assetChange)
        } else if (assetChange?.__typename === 'TokenTransfer') {
          acc.TokenTransfer.push(assetChange)
        } else if (assetChange?.__typename === 'TokenApproval') {
          acc.TokenApproval.push(assetChange)
        }

        return acc
      },
      {
        NftTransfer: [],
        TokenTransfer: [],
        TokenApproval: [],
        NftApproval: [],
        NftApproveForAll: [],
      },
    )

    const supportedChain = supportedChainIdFromGQLChain(assetActivity.chain)
    if (!supportedChain) {
      getLogger().error(new Error('Invalid activity from unsupported chain received from GQL'), {
        tags: {
          file: 'parseRemote',
          function: 'parseRemoteActivity',
        },
        extra: { assetActivity },
      })
      return undefined
    }

    const defaultFields = {
      hash: assetActivity.details.hash,
      chainId: supportedChain,
      status: assetActivity.details.status,
      timestamp: assetActivity.timestamp,
      logos: getLogoSrcs(changes),
      title: assetActivity.details.type,
      descriptor: assetActivity.details.to,
      from: assetActivity.details.from,
      nonce: assetActivity.details.nonce,
      isSpam: isSpam(changes, assetActivity.details, account),
      type: assetActivity.details.type,
    }

    const parsedFields = ActivityParserByType[assetActivity.details.type]?.(
      changes,
      formatNumberOrString,
      assetActivity as TransactionActivity,
      contractMetadata,
    )
    return { ...defaultFields, ...parsedFields }
  } catch (e) {
    getLogger().debug('parseRemote', 'parseRemoteActivity', 'Failed to parse remote activity', {
      error: e,
      extra: { assetActivity },
    })
    return undefined
  }
}

export function parseRemoteActivities(
  assetActivities: (AssetActivityPartsFragment | undefined)[] | undefined,
  account: string,
  formatNumberOrString: FormatNumberOrStringFunctionType,
  contractMetadata?: Record<string, Partial<Activity>>,
) {
  return assetActivities?.reduce((acc: { [hash: string]: Activity }, assetActivity) => {
    const activity = parseRemoteActivity(assetActivity, account, formatNumberOrString, contractMetadata)
    if (activity) {
      acc[activity.hash] = activity
    }
    return acc
  }, {})
}

const getTimeSince = (timestamp: number) => {
  const seconds = Math.floor(Date.now() - timestamp * 1000)
  const y = i18n.t('common.timeYears')
  const mo = i18n.t('common.timeMonths')
  const d = i18n.t('common.timeDays')
  const h = i18n.t('common.timeHours')
  const m = i18n.t('common.timeMinutes')
  const s = i18n.t('common.timeSeconds')

  let interval
  if ((interval = seconds / ms(`1y`)) > 1) {
    return Math.floor(interval) + y
  }
  if ((interval = seconds / ms(`30d`)) > 1) {
    return Math.floor(interval) + mo
  }
  if ((interval = seconds / ms(`1d`)) > 1) {
    return Math.floor(interval) + d
  }
  if ((interval = seconds / ms(`1h`)) > 1) {
    return Math.floor(interval) + h
  }
  if ((interval = seconds / ms(`1m`)) > 1) {
    return Math.floor(interval) + m
  }
  return Math.floor(seconds / ms(`1s`)) + s
}

/**
 * Keeps track of the time since a given timestamp, keeping it up to date every second when necessary
 * @param timestamp
 * @returns
 */
export function useTimeSince(timestamp: number) {
  const [timeSince, setTimeSince] = useState<string>(getTimeSince(timestamp))

  useEffect(() => {
    const refreshTime = () =>
      setTimeout(() => {
        if (Math.floor(Date.now() - timestamp * 1000) / ms(`61s`) <= 1) {
          setTimeSince(getTimeSince(timestamp))
          timeout = refreshTime()
        }
      }, ms(`1s`))

    let timeout = refreshTime()

    return () => {
      timeout && clearTimeout(timeout)
    }
  }, [timestamp])

  return timeSince
}
