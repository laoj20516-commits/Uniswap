import { TransactionResponse } from '@ethersproject/abstract-provider'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  BridgeTransactionInfo as UniswapBridgeTransactionInfo,
  ExactInputSwapTransactionInfo as UniswapExactInputSwapTransactionInfo,
  ExactOutputSwapTransactionInfo as UniswapExactOutputSwapTransactionInfo,
  LiquidityTransactionInfo,
  TransactionType as UniswapTransactionType,
  TransactionTypeInfo,
  WebOnlyTransactionInfo,
} from 'uniswap/src/features/transactions/types/transactionDetails'

export type ExactInputSwapTransactionInfo = UniswapExactInputSwapTransactionInfo
export type ExactOutputSwapTransactionInfo = UniswapExactOutputSwapTransactionInfo
import { TransactionStep, TransactionStepType } from 'uniswap/src/features/transactions/steps/types'
import { ValidatedTransactionRequest } from 'uniswap/src/features/transactions/swap/utils/trade'

/**
 * Numeric transaction types for display/UI (constants, activity titles, etc.).
 * Stored transactions use TransactionTypeInfo from uniswap (string enum).
 * Use getWebTransactionType(info) to get this for display.
 */
export enum WebTransactionType {
  APPROVAL = 0,
  SWAP = 1,
  DEPOSIT_LIQUIDITY_STAKING = 2,
  WITHDRAW_LIQUIDITY_STAKING = 3,
  CLAIM = 4,
  VOTE = 5,
  DELEGATE = 6,
  WRAP = 7,
  CREATE_V3_POOL = 8,
  ADD_LIQUIDITY_V3_POOL = 9,
  ADD_LIQUIDITY_V2_POOL = 10,
  MIGRATE_LIQUIDITY_V2_TO_V3 = 11,
  COLLECT_FEES = 12,
  REMOVE_LIQUIDITY_V3 = 13,
  SUBMIT_PROPOSAL = 14,
  QUEUE = 15,
  EXECUTE = 16,
  BUY = 17,
  SEND = 18,
  RECEIVE = 19,
  MINT = 20,
  BURN = 21,
  BORROW = 22,
  REPAY = 23,
  DEPLOY = 24,
  CANCEL = 25,
  LIMIT = 26,
  INCREASE_LIQUIDITY = 27,
  DECREASE_LIQUIDITY = 28,
  BRIDGE = 29,
  CREATE_POSITION = 30,
  MIGRATE_LIQUIDITY_V3_TO_V4 = 31,
  LP_INCENTIVES_CLAIM_REWARDS = 32,
  PERMIT = 33,
}

/** @deprecated Use WebTransactionType */
export const TransactionType = WebTransactionType

/**
 * Map uniswap TransactionTypeInfo to WebTransactionType for display.
 */
export function getWebTransactionType(info: TransactionTypeInfo): WebTransactionType {
  const infoType = (info as { type: UniswapTransactionType | number }).type
  // Legacy: info.type was numeric (0, 1, ...)
  if (typeof infoType === 'number') {
    return infoType as WebTransactionType
  }
  if (infoType === UniswapTransactionType.WebOnly) {
    return (info as WebOnlyTransactionInfo).webType as WebTransactionType
  }
  if (infoType === UniswapTransactionType.Liquidity) {
    return (info as LiquidityTransactionInfo).webType as WebTransactionType
  }
  const map: Partial<Record<UniswapTransactionType, WebTransactionType>> = {
    [UniswapTransactionType.Approve]: WebTransactionType.APPROVAL,
    [UniswapTransactionType.Swap]: WebTransactionType.SWAP,
    [UniswapTransactionType.Bridge]: WebTransactionType.BRIDGE,
    [UniswapTransactionType.Send]: WebTransactionType.SEND,
    [UniswapTransactionType.Wrap]: WebTransactionType.WRAP,
  }
  return (map[infoType as UniswapTransactionType] ?? WebTransactionType.SWAP) as WebTransactionType
}

/** Unified transaction info - same type as uniswap's TransactionTypeInfo */
export type TransactionInfo = TransactionTypeInfo
export type { TransactionTypeInfo }

/** Type guards and aliases for common patterns */
export function isBridgeTransactionInfo(
  info: TransactionTypeInfo,
): info is UniswapBridgeTransactionInfo {
  const type = (info as { type: UniswapTransactionType | number }).type
  return (
    type === UniswapTransactionType.Bridge ||
    (typeof type === 'number' && type === WebTransactionType.BRIDGE)
  )
}

interface BaseTransactionDetails {
  status: TransactionStatus
  hash: string
  batchInfo?: { connectorId?: string; batchId: string; chainId: UniverseChainId }
  addedTime: number
  from: string
  info: TransactionInfo
  nonce?: number
  cancelled?: true
}

export interface PendingTransactionDetails extends BaseTransactionDetails {
  status: TransactionStatus.Pending
  lastCheckedBlockNumber?: number
  /** Wall-clock ms of the last receipt poll (idle tip rechecks when blocks stall). */
  lastCheckedAt?: number
  deadline?: number
}

export interface ConfirmedTransactionDetails extends BaseTransactionDetails {
  status: TransactionStatus.Confirmed | TransactionStatus.Failed
  confirmedTime: number
}

export type TransactionDetails = PendingTransactionDetails | ConfirmedTransactionDetails

export type VitalTxFields = Pick<TransactionResponse, 'hash' | 'nonce' | 'data'>

export type LpIncentivesClaimTransactionStep = TransactionStep & {
  type: TransactionStepType.CollectLpIncentiveRewardsTransactionStep
  txRequest: ValidatedTransactionRequest
}
