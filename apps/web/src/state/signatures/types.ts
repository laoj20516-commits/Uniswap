import { OffchainOrderType } from 'state/routing/types'
import {
  ExactInputSwapTransactionInfo,
  ExactOutputSwapTransactionInfo,
} from 'state/transactions/types'
import { UniswapXOrderStatus } from 'types/uniswapx'
import {
  AssetActivityPartsFragment,
  SwapOrderDetailsPartsFragment,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { Prettify } from 'viem/chains'

export type OrderActivity = AssetActivityPartsFragment & { details: SwapOrderDetailsPartsFragment }

export enum SignatureType {
  SIGN_UNISWAPX_ORDER = 'signUniswapXOrder',
  SIGN_UNISWAPX_V2_ORDER = 'signUniswapXV2Order',
  SIGN_UNISWAPX_V3_ORDER = 'signUniswapXV3Order',
  SIGN_LIMIT = 'signLimit',
  SIGN_PRIORITY_ORDER = 'signPriorityOrder',
}

export const OFFCHAIN_ORDER_TYPE_TO_SIGNATURE_TYPE: Partial<
  Record<OffchainOrderType, SignatureType>
> = {
  [OffchainOrderType.DUTCH_AUCTION]: SignatureType.SIGN_UNISWAPX_ORDER,
  [OffchainOrderType.DUTCH_V2_AUCTION]: SignatureType.SIGN_UNISWAPX_V2_ORDER,
  [OffchainOrderType.DUTCH_V3_AUCTION]: SignatureType.SIGN_UNISWAPX_V3_ORDER,
  [OffchainOrderType.LIMIT_ORDER]: SignatureType.SIGN_LIMIT,
  [OffchainOrderType.PRIORITY_ORDER]: SignatureType.SIGN_PRIORITY_ORDER,
}

interface BaseSignatureFields {
  type?: SignatureType
  id: string
  addedTime: number
  chainId: UniverseChainId
  expiry?: number
  offerer: string
}

/**
 * Frontend (app state) order shape: what we store and display for UniswapX orders.
 *
 * Relationship with backend UniswapXBackendOrder (types/uniswapx):
 * - Same order identity (orderHash). Backend type is the status API response (encodedOrder, input/outputs, etc.).
 * - This type is built from (1) signing flow (trade → orderHash, swapInfo, chainId, offerer) and
 *   (2) polling updates: we only merge orderStatus, txHash, settledAmounts from the backend response.
 * - So backend and frontend are consistent in data (orderHash, status, amounts); the shapes differ
 *   because we do not store the full API entity in state.
 *
 * `UniswapXOrderDetails` is used for both submitting orders and fetching order details.
 * - `type` is required for order submission; marked as optional due to the difficulty in distinguishing between X v1 & v2 orders when fetching details from on-chain data
 * - `encodedOrder` is required for order submission; marked is optional as it's not returned by the GQL TransactionDetails schema when fetching order details
 * - `txHash` is defined for filled order only. `orderHash` !== `txHash`
 */
interface BaseUniswapXOrderDetails extends BaseSignatureFields {
  orderHash: string
  type?: SignatureType
  swapInfo: (ExactInputSwapTransactionInfo | ExactOutputSwapTransactionInfo) & {
    isUniswapXOrder: true
  }
  encodedOrder?: string
}

export interface UnfilledUniswapXOrderDetails extends BaseUniswapXOrderDetails {
  status: Exclude<UniswapXOrderStatus, UniswapXOrderStatus.FILLED>
  txHash?: undefined
}

export interface FilledUniswapXOrderDetails extends BaseUniswapXOrderDetails {
  status: UniswapXOrderStatus.FILLED
  txHash: string
}

export type UniswapXOrderDetails = Prettify<
  UnfilledUniswapXOrderDetails | FilledUniswapXOrderDetails
>

export type SignatureDetails = UniswapXOrderDetails
