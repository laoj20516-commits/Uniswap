import { TradeType } from '@uniswap/sdk-core'
import { parseUnits } from 'ethers/lib/utils'
import { gqlToCurrency, supportedChainIdFromGQLChain } from 'graphql/data/util'
import store from 'state'
import { addSignature } from 'state/signatures/reducer'
import { OrderActivity, SignatureDetails, SignatureType } from 'state/signatures/types'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { UniswapXOrderStatus } from 'types/uniswapx'
import {
  SwapOrderStatus,
  SwapOrderType,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getLogger } from 'utilities/src/logger/logger'
import { currencyId } from 'utils/currencyId'

const SIGNATURE_TYPE_MAP: { [key in SwapOrderType]: SignatureType } = {
  [SwapOrderType.Limit]: SignatureType.SIGN_LIMIT,
  [SwapOrderType.Dutch]: SignatureType.SIGN_UNISWAPX_ORDER,
  [SwapOrderType.DutchV2]: SignatureType.SIGN_UNISWAPX_V2_ORDER,
  [SwapOrderType.DutchV3]: SignatureType.SIGN_UNISWAPX_V3_ORDER,
  [SwapOrderType.Priority]: SignatureType.SIGN_PRIORITY_ORDER,
}

const ORDER_STATUS_MAP: { [key in SwapOrderStatus]: UniswapXOrderStatus } = {
  [SwapOrderStatus.Open]: UniswapXOrderStatus.OPEN,
  [SwapOrderStatus.Expired]: UniswapXOrderStatus.EXPIRED,
  [SwapOrderStatus.Error]: UniswapXOrderStatus.ERROR,
  [SwapOrderStatus.InsufficientFunds]: UniswapXOrderStatus.INSUFFICIENT_FUNDS,
  [SwapOrderStatus.Filled]: UniswapXOrderStatus.FILLED,
  [SwapOrderStatus.Cancelled]: UniswapXOrderStatus.CANCELLED,
}

export function parseRemote({ chain, details, timestamp }: OrderActivity): SignatureDetails {
  const chainId = supportedChainIdFromGQLChain(chain)
  if (!chainId) {
    const error = new Error('Invalid activity from unsupported chain received from GQL')
    getLogger().error(error, {
      tags: {
        file: 'parseRemote',
        function: 'parseRemote',
      },
      extra: { details },
    })
    throw error
  }

  const status = ORDER_STATUS_MAP[details.orderStatus]
  const isFilled = status === UniswapXOrderStatus.FILLED
  const signatureType = SIGNATURE_TYPE_MAP[details.swapOrderType]

  function parseRemoteAmountToRaw(
    amount: string,
    decimals: number,
    field: 'inputTokenQuantity' | 'outputTokenQuantity',
  ): string {
    let raw = '0'
    try {
      raw = parseUnits(amount, decimals).toString()
    } catch {
      // Some backend payloads can include more fractional digits than token decimals.
      // Fall through to positive-number fallback instead of crashing the whole activity row.
    }
    if (raw !== '0') {
      return raw
    }

    const parsed = Number(amount)
    // Backend can round tiny positive values down to "0.000000". Keep activity visible by
    // falling back to minimum non-zero unit instead of throwing and dropping the entry.
    if (Number.isFinite(parsed) && parsed > 0) {
      getLogger().warn('parseRemote', 'parseRemoteAmountToRaw', 'Rounded-to-zero remote amount, using minimum unit', {
        field,
        amount,
        decimals,
        orderId: details.id,
        orderHash: details.hash,
      })
      return '1'
    }
    return raw
  }

  const inputTokenQuantity = parseRemoteAmountToRaw(
    details.inputTokenQuantity,
    details.inputToken.decimals ?? 0,
    'inputTokenQuantity',
  )
  const outputTokenQuantity = parseRemoteAmountToRaw(
    details.outputTokenQuantity,
    details.outputToken.decimals ?? 0,
    'outputTokenQuantity',
  )

  const signature: SignatureDetails = {
    id: details.id,
    type: signatureType,
    offerer: details.offerer,
    chainId,
    orderHash: details.hash,
    expiry: details.expiry,
    encodedOrder: details.encodedOrder,
    addedTime: timestamp,
    ...(isFilled
      ? {
          status: UniswapXOrderStatus.FILLED,
          txHash: details.hash,
        }
      : {
          status,
          txHash: undefined,
        }),

    swapInfo: {
      isUniswapXOrder: true,
      type: UniswapTransactionType.Swap,
      // This doesn't affect the display, but we don't know this value from the remote activity.
      tradeType: TradeType.EXACT_INPUT,
      inputCurrencyId: currencyId(gqlToCurrency(details.inputToken)),
      outputCurrencyId: currencyId(gqlToCurrency(details.outputToken)),
      inputCurrencyAmountRaw: inputTokenQuantity,
      expectedOutputCurrencyAmountRaw: outputTokenQuantity,
      minimumOutputCurrencyAmountRaw: outputTokenQuantity,
      settledOutputCurrencyAmountRaw: isFilled ? outputTokenQuantity : undefined,
    },
  }

  if (status === UniswapXOrderStatus.OPEN) {
    // Update this asynchronously to avoid updating other components during this render cycle.
    setTimeout(() => {
      store.dispatch(addSignature(signature))
    }, 0)
  }

  return signature
}
