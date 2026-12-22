import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAccount } from 'hooks/useAccount'
import ms from 'ms'
import { useAppDispatch } from 'state/hooks'
import {
  getAtomicSupportedChainIds,
  handleGetCapabilities,
} from 'state/walletCapabilities/lib/handleGetCapabilities'
import {
  publishWalletCapabilitiesSupported,
  publishWalletCapabilitiesUnsupported,
} from 'state/walletCapabilities/lib/walletCapabilitiesDiagnostics'
import {
  setCapabilitiesByChain,
  setCapabilitiesNotSupported,
} from 'state/walletCapabilities/reducer'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { getLogger } from 'utilities/src/logger/logger'
import { useEvent } from 'utilities/src/react/hooks'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { numberToHex } from 'uniswap/src/utils/hex'

/**
 * [public] useWalletGetCapabilitiesMutation -- gets the wallet capabilities for the current account
 * @returns a mutation that gets the wallet capabilities for the current account
 */
export function useWalletGetCapabilitiesMutation() {
  const queryClient = useQueryClient()
  const dispatch = useAppDispatch()
  const logger = getLogger()
  const isWalletGetCapabilitiesDisabled = useIsWalletGetCapabilitiesDisabled()
  const account = useAccount()

  // use query cache to dedupe and cache the capabilities for 5 minutes
  const fetchCapabilities = useEvent(async () => {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const data = await queryClient.ensureQueryData({
      ...getCapabilitiesQueryOptions({
        address: account.address,
      }),
      revalidateIfStale: true,
    })
    const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
    if (data) {
      publishWalletCapabilitiesSupported({
        byChain: data,
        durationMs,
        atomicSupportedChainIds: getAtomicSupportedChainIds(data).map((id) => numberToHex(id)),
      })
    } else {
      // handleGetCapabilities returns null on timeout or invalid payload (not throw).
      publishWalletCapabilitiesUnsupported({
        reason: durationMs >= 4_500 ? 'timeout' : 'unsupported',
        durationMs,
      })
    }
    return data
  })
  return useMutation({
    mutationFn: isWalletGetCapabilitiesDisabled
      ? async () => {
          publishWalletCapabilitiesUnsupported({ reason: 'unsupported', durationMs: 0 })
          return null
        }
      : fetchCapabilities,
    onSuccess: (data) => {
      if (data) {
        dispatch(setCapabilitiesByChain(data))
      } else {
        dispatch(setCapabilitiesNotSupported())
      }
    },
    onError: (error) => {
      logger?.error(error, {
        tags: {
          file: 'useWalletCapabilities.ts',
          function: 'useWalletGetCapabilitiesMutation',
        },
      })
      publishWalletCapabilitiesUnsupported({
        reason: 'error',
        lastError: error instanceof Error ? error.message : String(error),
      })
      dispatch(setCapabilitiesNotSupported())
    },
    retry: 3,
  })
}

function useIsWalletGetCapabilitiesDisabled(): boolean {
  return useFeatureFlag(FeatureFlags.ForceDisableWalletGetCapabilities)
}

const getCapabilitiesQueryOptions = (ctx: { address?: string }) => {
  return queryOptions({
    queryKey: [ReactQueryCacheKey.WalletGetCapabilities, ctx.address],
    queryFn: () => handleGetCapabilities(),
    staleTime: ms('1m'),
    gcTime: ms('5m'),
    enabled: !!ctx.address,
  })
}
