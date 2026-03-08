import { BigDecimal, BigInt, log } from '@graphprotocol/graph-ts'

import {
  CampaignCreated as CampaignCreatedEvent,
  RewardsDistributed as RewardsDistributedEvent,
  CampaignEnded as CampaignEndedEvent,
  CampaignPaused as CampaignPausedEvent,
  CampaignCancelled as CampaignCancelledEvent,
} from '../types/RewardsContract/RewardsContract'
import {
  createOrUpdateRewardsCampaign,
  endRewardsCampaign,
  updateDistributedRewards,
  pauseRewardsCampaign,
  cancelRewardsCampaign,
} from './rewards'
import { ADDRESS_ZERO, ZERO_BD, ZERO_BI } from '../utils/constants'

/**
 * Rewards Contract Event Handlers
 *
 * Handles rewards contract events for V4 pool incentive campaigns.
 * Update subgraph.yaml with actual RewardsContract address when deployed.
 */

/**
 * Handle CampaignCreated event
 *
 * Event: CampaignCreated(poolId, campaignId, startTime, endTime, totalReward, rewardToken, boostedApr)
 * - endTime of 0 means ongoing campaign (no end)
 * - rewardToken of 0x0 means no specific reward token
 * - boostedApr is typically in basis points (10000 = 100%)
 */
export function handleCampaignCreated(event: CampaignCreatedEvent): void {
  const poolId = event.params.poolId.toHexString()
  const campaignId = event.params.campaignId.toString()
  const startTimestamp: BigInt = event.params.startTime
  const endTime: BigInt = event.params.endTime
  const endTimestamp: BigInt = endTime.gt(ZERO_BI) ? endTime : ZERO_BI
  const totalAllocation = event.params.totalReward.toBigDecimal()
  const rewardTokenAddr = event.params.rewardToken.toHexString()
  const rewardToken = rewardTokenAddr == ADDRESS_ZERO ? '' : rewardTokenAddr
  const boostedAprBps = event.params.boostedApr.toBigDecimal()
  const boostedApr = boostedAprBps.div(BigDecimal.fromString('10000'))
  const blockNumber: BigInt = event.block.number
  const timestamp: BigInt = event.block.timestamp

  createOrUpdateRewardsCampaign(
    poolId,
    campaignId,
    startTimestamp,
    endTimestamp,
    boostedApr,
    totalAllocation,
    ZERO_BD,
    rewardToken,
    blockNumber,
    timestamp
  )

  log.info('CampaignCreated: poolId={}, campaignId={}, startTime={}, endTime={}', [
    poolId,
    campaignId,
    startTimestamp.toString(),
    endTime.toString(),
  ])
}

/**
 * Handle RewardsDistributed event
 *
 * Event: RewardsDistributed(poolId, campaignId, amount)
 */
export function handleRewardsDistributed(event: RewardsDistributedEvent): void {
  const poolId = event.params.poolId.toHexString()
  const campaignId = event.params.campaignId.toString()
  const campaignEntityId = `${poolId}-${campaignId}`
  const amount = event.params.amount.toBigDecimal()
  const blockNumber: BigInt = event.block.number
  const timestamp: BigInt = event.block.timestamp

  updateDistributedRewards(
    campaignEntityId,
    amount,
    blockNumber,
    timestamp
  )

  log.info('RewardsDistributed: poolId={}, campaignId={}, amount={}', [
    poolId,
    campaignId,
    amount.toString(),
  ])
}

/**
 * Handle CampaignEnded event
 *
 * Event: CampaignEnded(poolId, campaignId, refundAmount)
 */
export function handleCampaignEnded(event: CampaignEndedEvent): void {
  const poolId = event.params.poolId.toHexString()
  const campaignId = event.params.campaignId.toString()
  const campaignEntityId = `${poolId}-${campaignId}`
  const blockNumber: BigInt = event.block.number
  const timestamp: BigInt = event.block.timestamp

  endRewardsCampaign(campaignEntityId, blockNumber, timestamp)

  log.info('CampaignEnded: poolId={}, campaignId={}', [poolId, campaignId])
}

/**
 * Handle CampaignPaused event
 *
 * Event: CampaignPaused(poolId, campaignId)
 */
export function handleCampaignPaused(event: CampaignPausedEvent): void {
  const poolId = event.params.poolId.toHexString()
  const campaignId = event.params.campaignId.toString()
  const campaignEntityId = `${poolId}-${campaignId}`
  const blockNumber: BigInt = event.block.number
  const timestamp: BigInt = event.block.timestamp

  pauseRewardsCampaign(campaignEntityId, blockNumber, timestamp)

  log.info('CampaignPaused: poolId={}, campaignId={}', [poolId, campaignId])
}

/**
 * Handle CampaignCancelled event
 *
 * Event: CampaignCancelled(poolId, campaignId)
 */
export function handleCampaignCancelled(event: CampaignCancelledEvent): void {
  const poolId = event.params.poolId.toHexString()
  const campaignId = event.params.campaignId.toString()
  const campaignEntityId = `${poolId}-${campaignId}`
  const blockNumber: BigInt = event.block.number
  const timestamp: BigInt = event.block.timestamp

  cancelRewardsCampaign(campaignEntityId, blockNumber, timestamp)

  log.info('CampaignCancelled: poolId={}, campaignId={}', [poolId, campaignId])
}
