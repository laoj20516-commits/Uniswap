import { BigInt, BigDecimal, log } from '@graphprotocol/graph-ts'

import { Pool, RewardsCampaign } from '../types/schema'
import { ZERO_BD, ZERO_BI, ONE_BI } from '../utils/constants'

/**
 * Rewards Campaign Mapping
 *
 * Handles rewards campaign data for V4 pools.
 * Supports both on-chain contract events and external API synchronization.
 */

/**
 * Create or update a rewards campaign
 *
 * @param poolId - Pool ID (bytes32 as hex string)
 * @param campaignId - Unique campaign identifier
 * @param startTimestamp - Campaign start timestamp
 * @param endTimestamp - Campaign end timestamp (use ZERO_BI if ongoing)
 * @param boostedApr - Boosted APR as decimal (e.g., 12.5 for 12.5%)
 * @param totalAllocation - Total reward allocation in wei/smallest unit
 * @param distributed - Amount of rewards distributed so far
 * @param rewardToken - Reward token address (use '' if none)
 * @param blockNumber - Current block number
 * @param timestamp - Current timestamp
 * @returns Created or updated RewardsCampaign entity
 */
export function createOrUpdateRewardsCampaign(
  poolId: string,
  campaignId: string,
  startTimestamp: BigInt,
  endTimestamp: BigInt,
  boostedApr: BigDecimal,
  totalAllocation: BigDecimal,
  distributed: BigDecimal,
  rewardToken: string,
  blockNumber: BigInt,
  timestamp: BigInt
): RewardsCampaign {
  const id = `${poolId}-${campaignId}`

  // Validate inputs - clamp negative values to zero
  const safeTotalAllocation = totalAllocation.lt(ZERO_BD) ? ZERO_BD : totalAllocation
  const safeDistributed = distributed.lt(ZERO_BD) ? ZERO_BD : distributed

  // Validate timestamps
  if (startTimestamp.lt(ZERO_BI)) {
    log.warning('Invalid startTimestamp (negative) for campaign: {}', [id])
  }
  const hasEndTime = endTimestamp.gt(ZERO_BI)
  if (hasEndTime && endTimestamp.minus(startTimestamp).lt(ONE_BI)) {
    log.warning('Invalid endTimestamp (must be after startTimestamp) for campaign: {}', [id])
  }

  let campaign = RewardsCampaign.load(id)

  if (campaign == null) {
    // Create new campaign
    campaign = new RewardsCampaign(id)
    campaign.pool = poolId
    campaign.createdAtTimestamp = timestamp
    campaign.createdAtBlockNumber = blockNumber
    campaign.status = 'ACTIVE'
    log.info('Created new RewardsCampaign: {} for pool: {}', [id, poolId])
  } else {
    log.info('Updating existing RewardsCampaign: {} for pool: {}', [id, poolId])
  }

  // Update campaign fields
  campaign.startTimestamp = startTimestamp
  campaign.endTimestamp = endTimestamp
  campaign.boostedApr = boostedApr
  campaign.totalRewardAllocation = safeTotalAllocation
  campaign.distributedRewards = safeDistributed
  campaign.updatedAtTimestamp = timestamp
  campaign.updatedAtBlockNumber = blockNumber

  if (rewardToken.length > 0) {
    campaign.rewardToken = rewardToken
  } else {
    campaign.rewardToken = null
  }

  // Update status based on timestamps (ZERO_BI endTimestamp = no end)
  const now = timestamp
  if (hasEndTime && now.gt(endTimestamp)) {
    campaign.status = 'ENDED'
  } else if (now.lt(startTimestamp)) {
    campaign.status = 'PENDING'
  } else {
    campaign.status = 'ACTIVE'
  }

  campaign.save()

  // Update pool's active campaign
  const pool = Pool.load(poolId)
  if (pool != null) {
    // Only set as active if campaign is currently active
    if (campaign.status == 'ACTIVE') {
      pool.activeRewardsCampaign = id
    } else if (pool.activeRewardsCampaign == id) {
      // Clear active campaign if it's no longer active
      pool.activeRewardsCampaign = null
    }
    pool.save()
  } else {
    log.warning('Pool not found when updating rewards campaign: {}', [poolId])
  }

  return campaign
}

/**
 * End a rewards campaign
 *
 * @param campaignId - Campaign ID
 * @param blockNumber - Current block number
 * @param timestamp - Current timestamp
 */
export function endRewardsCampaign(
  campaignId: string,
  blockNumber: BigInt,
  timestamp: BigInt
): void {
  const campaign = RewardsCampaign.load(campaignId)
  if (campaign == null) {
    log.warning('RewardsCampaign not found when ending: {}', [campaignId])
    return
  }

  campaign.status = 'ENDED'
  campaign.updatedAtTimestamp = timestamp
  campaign.updatedAtBlockNumber = blockNumber
  campaign.save()

  // Clear pool's active campaign if this was the active one
  const pool = Pool.load(campaign.pool)
  if (pool != null && pool.activeRewardsCampaign == campaignId) {
    pool.activeRewardsCampaign = null
    pool.save()
  }
}

/**
 * Update distributed rewards amount
 *
 * @param campaignId - Campaign ID
 * @param additionalDistributed - Additional amount distributed
 * @param blockNumber - Current block number
 * @param timestamp - Current timestamp
 */
export function updateDistributedRewards(
  campaignId: string,
  additionalDistributed: BigDecimal,
  blockNumber: BigInt,
  timestamp: BigInt
): void {
  const campaign = RewardsCampaign.load(campaignId)
  if (campaign == null) {
    log.warning('RewardsCampaign not found when updating distributed rewards: {}', [campaignId])
    return
  }

  if (additionalDistributed.le(ZERO_BD)) {
    return // No update needed when nothing was distributed
  }

  campaign.distributedRewards = campaign.distributedRewards.plus(additionalDistributed)
  campaign.updatedAtTimestamp = timestamp
  campaign.updatedAtBlockNumber = blockNumber
  campaign.save()
}

/**
 * Pause a rewards campaign
 *
 * @param campaignId - Campaign ID
 * @param blockNumber - Current block number
 * @param timestamp - Current timestamp
 */
export function pauseRewardsCampaign(
  campaignId: string,
  blockNumber: BigInt,
  timestamp: BigInt
): void {
  const campaign = RewardsCampaign.load(campaignId)
  if (campaign == null) {
    log.warning('RewardsCampaign not found when pausing: {}', [campaignId])
    return
  }

  campaign.status = 'PAUSED'
  campaign.updatedAtTimestamp = timestamp
  campaign.updatedAtBlockNumber = blockNumber
  campaign.save()
}

/**
 * Cancel a rewards campaign
 *
 * @param campaignId - Campaign ID
 * @param blockNumber - Current block number
 * @param timestamp - Current timestamp
 */
export function cancelRewardsCampaign(
  campaignId: string,
  blockNumber: BigInt,
  timestamp: BigInt
): void {
  const campaign = RewardsCampaign.load(campaignId)
  if (campaign == null) {
    log.warning('RewardsCampaign not found when cancelling: {}', [campaignId])
    return
  }

  campaign.status = 'CANCELLED'
  campaign.updatedAtTimestamp = timestamp
  campaign.updatedAtBlockNumber = blockNumber
  campaign.save()

  // Clear pool's active campaign if this was the active one
  const pool = Pool.load(campaign.pool)
  if (pool != null && pool.activeRewardsCampaign == campaignId) {
    pool.activeRewardsCampaign = null
    pool.save()
  }
}

