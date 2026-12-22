import type { Token } from '@uniswap/sdk-core'
import { formatTokenAmount } from 'components/Liquidity/utils'
import { lpIncentivesLastClaimedAtom } from 'hooks/useLpIncentives'
import { useAtom } from 'jotai'
import ms from 'ms'
import { useEffect, useMemo } from 'react'
import { useGetPoolsRewards } from 'uniswap/src/data/rest/getPoolsRewards'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getLogger } from 'utilities/src/logger/logger'

const FIVE_MINUTES_MS = ms('5m')

export interface UseLpIncentiveRewardsCardParams {
  walletAddress?: `0x${string}`
  chainIds?: number[]
  token: Token
  initialHasCollectedRewards: boolean
  setTokenRewards: (value: string) => void
}

export interface UseLpIncentiveRewardsCardResult {
  /** Raw total unclaimed UNI from API */
  totalUnclaimedAmountUni?: string
  isLoading: boolean
  error: unknown
  /** True when rewards are considered claimed (initial flag or recent optimistic update) */
  effectivelyClaimed: boolean
  /** Formatted display string for rewards amount */
  lpIncentiveRewards: string
  /** True if user has at least 0.001 UNI to collect */
  userHasRewards: boolean
  /** True if parsing/formatting rewards failed */
  isParseRewardsError: boolean
  /** True when collect button should be disabled */
  isCollectButtonDisabled: boolean
  /** True when there is an API or parse error */
  rewardsError: boolean
}

export function useLpIncentiveRewardsCard({
  walletAddress,
  chainIds = [UniverseChainId.Mainnet as number],
  token,
  initialHasCollectedRewards,
  setTokenRewards,
}: UseLpIncentiveRewardsCardParams): UseLpIncentiveRewardsCardResult {
  const {
    data: rewardsData,
    isLoading,
    error,
  } = useGetPoolsRewards({ walletAddress, chainIds }, Boolean(walletAddress))

  const [lastClaimed, setLastClaimed] = useAtom(lpIncentivesLastClaimedAtom)

  const effectivelyClaimed = useMemo(() => {
    if (initialHasCollectedRewards) {
      return true
    }
    if (!lastClaimed || !rewardsData?.totalUnclaimedAmountUni) {
      return false
    }

    const timeDiff = Date.now() - lastClaimed.timestamp

    return timeDiff < FIVE_MINUTES_MS && rewardsData.totalUnclaimedAmountUni === lastClaimed.amount
  }, [initialHasCollectedRewards, lastClaimed, rewardsData?.totalUnclaimedAmountUni])

  const { lpIncentiveRewards, userHasRewards, isParseRewardsError } = useMemo(() => {
    if (effectivelyClaimed) {
      return {
        lpIncentiveRewards: '0',
        userHasRewards: false,
        isParseRewardsError: false,
      }
    }

    try {
      const threshold = BigInt(10) ** BigInt(token.decimals - 3)
      const rewards = rewardsData?.totalUnclaimedAmountUni ?? '0'

      return {
        lpIncentiveRewards: formatTokenAmount(rewards, token.decimals),
        userHasRewards: BigInt(rewards) >= threshold,
        isParseRewardsError: false,
      }
    } catch (e) {
      getLogger().error(e, {
        tags: { file: 'useLpIncentiveRewardsCard.ts', function: 'lpIncentiveRewards' },
      })

      return {
        lpIncentiveRewards: '-',
        userHasRewards: false,
        isParseRewardsError: true,
      }
    }
  }, [effectivelyClaimed, rewardsData?.totalUnclaimedAmountUni, token.decimals])

  const isCollectButtonDisabled = useMemo(
    () => Boolean(!userHasRewards || error),
    [userHasRewards, error],
  )

  useEffect(() => {
    if (effectivelyClaimed) {
      setTokenRewards('0')
      return
    }

    const rewards = rewardsData?.totalUnclaimedAmountUni ?? '0'
    setTokenRewards(rewards)
  }, [rewardsData?.totalUnclaimedAmountUni, setTokenRewards, effectivelyClaimed])

  useEffect(() => {
    if (lastClaimed && Date.now() - lastClaimed.timestamp > FIVE_MINUTES_MS) {
      setLastClaimed(null)
    }
  }, [lastClaimed, setLastClaimed])

  const rewardsError = useMemo(
    () => Boolean(error) || isParseRewardsError,
    [error, isParseRewardsError],
  )

  return {
    totalUnclaimedAmountUni: rewardsData?.totalUnclaimedAmountUni,
    isLoading,
    error,
    effectivelyClaimed,
    lpIncentiveRewards,
    userHasRewards,
    isParseRewardsError,
    isCollectButtonDisabled,
    rewardsError,
  }
}
