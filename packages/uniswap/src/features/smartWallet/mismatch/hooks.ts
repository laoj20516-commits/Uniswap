import { UseMutationResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useStatsigClientStatus } from 'uniswap/src/features/gating/hooks'
import { useMismatchContext } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'
import {
  getIsMismatchAccountQueryOptions,
  MisMatchQueryOptions,
  MisMatchQueryResult,
  MismatchResult,
} from 'uniswap/src/features/smartWallet/mismatch/queryOptions'
import { getLogger } from 'utilities/src/logger/logger'
import { useEvent, usePrevious } from 'utilities/src/react/hooks'

/**
 * Gets mismatch state for one chain from the account's bulk mismatch query.
 */
export function useIsMismatchAccountQuery(input?: { chainId?: number }): MisMatchQueryResult {
  const { defaultChainId } = useMismatchContext()
  const targetChainId = input?.chainId ?? defaultChainId
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  return useQuery({
    ...queryOptions,
    select: (data) => data[String(targetChainId)] ?? false,
  })
}

export function useHasAccountMismatchOnAnyChain(): boolean {
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  const { data } = useQuery({
    ...queryOptions,
    select: (result) => Object.values(result).some(Boolean),
  })
  return data ?? false
}

/**
 * Synchronous cache reader used by signing flows. The bulk query is populated on connect.
 */
export function useHasAccountMismatchCallback(): (chainId?: UniverseChainId) => boolean {
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  const queryClient = useQueryClient()
  return useEvent((chainId?: UniverseChainId) => {
    const data = queryClient.getQueryData<MismatchResult>(queryOptions.queryKey)
    if (!data) {
      return false
    }
    if (!chainId) {
      return Object.values(data).some(Boolean)
    }
    return data[String(chainId)] ?? false
  })
}

/**
 * Invalidate the one bulk account query when the connected chain changes.
 */
export function useCurrentAccountChainMismatchEffect(): void {
  const account = useMismatchContext().account
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!account.address || !account.chainId) {
      return
    }
    queryClient.invalidateQueries({ queryKey: queryOptions.queryKey }).catch(() => {})
  }, [account.address, account.chainId, queryOptions.queryKey, queryClient])
}

/**
 * Re-run mismatch after Statsig loads — Permit2 mismatch delegates arrive in dynamic config.
 */
export function useRefetchMismatchOnStatsigReadyEffect(): void {
  const { isStatsigReady } = useStatsigClientStatus()
  const wasStatsigReady = usePrevious(isStatsigReady)
  const { onHasAnyMismatch } = useMismatchContext()
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  const queryClient = useQueryClient()

  useEffect(() => {
    if (isStatsigReady && wasStatsigReady === false) {
      queryClient
        .invalidateQueries({ queryKey: queryOptions.queryKey, refetchType: 'all' })
        .then(() => {
          const data = queryClient.getQueryData<MismatchResult>(queryOptions.queryKey)
          if (data && Object.values(data).some(Boolean)) {
            onHasAnyMismatch()
          }
        })
        .catch(() => {})
    }
  }, [isStatsigReady, wasStatsigReady, queryOptions.queryKey, queryClient, onHasAnyMismatch])
}

export function useOnConnectCheckAllAccountChainMismatchEffect(): void {
  const { account, onHasAnyMismatch, isTestnetModeEnabled } = useMismatchContext()
  const currentMode = isTestnetModeEnabled ? 'testnet' : 'mainnet'
  const previousMode = usePrevious(currentMode)
  const { mutate, isPending, isSuccess, isError } = useAllAccountChainMismatchMutation({
    onHasAnyMismatch,
  })
  const checkedAddress = useRef<string | undefined>(undefined)
  const checkAllAccountChainMismatch = useEvent(() => {
    if (isPending || isSuccess || isError) {
      return
    }
    mutate()
  })

  useEffect(() => {
    if (previousMode !== currentMode) {
      checkAllAccountChainMismatch()
    }
  }, [currentMode, previousMode, checkAllAccountChainMismatch])

  useEffect(() => {
    if (account.address && account.address !== checkedAddress.current) {
      checkAllAccountChainMismatch()
      checkedAddress.current = account.address
    }
  }, [account.address, checkAllAccountChainMismatch])
}

/**
 * One query key and one `check_delegation` request for all EVM chains.
 */
function useAllAccountChainMismatchQueryOptions(): MisMatchQueryOptions {
  const { account, chains, isTestnetModeEnabled, mismatchCallback } = useMismatchContext()
  return useMemo(() => {
    const evmChains = chains.filter((chainId) => chainId !== UniverseChainId.Solana)
    return getIsMismatchAccountQueryOptions({
      hasMismatch: mismatchCallback,
      isMainnet: !isTestnetModeEnabled,
    })({
      address: account.address as Address | undefined,
      chainIds: evmChains,
    })
  }, [account.address, chains, isTestnetModeEnabled, mismatchCallback])
}

const useAllAccountChainMismatchMutation = (ctx: {
  onHasAnyMismatch: () => void
}): UseMutationResult<MismatchResult, Error, void> => {
  const queryOptions = useAllAccountChainMismatchQueryOptions()
  const queryClient = useQueryClient()
  const logger = getLogger()
  const account = useMismatchContext().account
  return useMutation({
    retry: (failureCount, error) => {
      const retryMode = isRetryableError(error)
      if (retryMode === 'retry') {
        return true
      }
      if (retryMode === 'noRetry') {
        return false
      }
      return failureCount < 3
    },
    mutationFn: async () => {
      if (!account.address) {
        return {}
      }
      return queryClient.fetchQuery({ ...queryOptions, staleTime: 0 })
    },
    onSuccess: (data) => {
      if (!account.address) {
        return
      }
      let hasMismatch = false
      for (const [chainId, mismatch] of Object.entries(data)) {
        if (mismatch) {
          hasMismatch = true
          logger?.info(
            'hooks.ts',
            'useAllAccountChainMismatchMutation',
            `mismatch found on chain ${chainId}`,
          )
        }
      }
      if (hasMismatch) {
        ctx.onHasAnyMismatch()
      }
    },
  })
}

function isRetryableError(error: Error): 'retry' | 'noRetry' | 'unknown' {
  const errorMessage = error.message
  const found = errorMessage
    ? Object.keys(ERROR_MAP).find((key) => errorMessage.toLowerCase().includes(key.toLowerCase()))
    : undefined
  const existing = found ? ERROR_MAP[found] : undefined
  if (existing) {
    return existing.retry ? 'retry' : 'noRetry'
  }
  return 'unknown'
}

const ERROR_MAP: Record<string, { retry: boolean }> = {
  UnknownRPCError: {
    retry: false,
  },
  'Not implemented': {
    retry: false,
  },
}
